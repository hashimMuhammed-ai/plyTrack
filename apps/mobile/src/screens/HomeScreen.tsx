import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Category,
  DailyReportResponse,
  ParsedEntry,
  Transaction,
} from '@plywood/shared-types';
import { ConfirmEntrySheet } from '../components/ConfirmEntrySheet';
import { EmptyState, ErrorBanner, ErrorState } from '../components/StateViews';
import { AppStackParamList } from '../navigation/types';
import {
  fetchCategories,
  fetchDailyReport,
  fetchRecentTransactions,
  getTodayISTDate,
  parseEntry,
} from '../services/entriesApi';
import {
  getQueuedEntries,
  QueuedConfirmEntry,
  syncQueuedEntries,
} from '../services/offlineQueue';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';
import {
  formatShortDate,
  TRANSACTION_TYPE_META,
} from '../utils/transactionMeta';

const QUICK_EXAMPLES = [
  'wood buyed 100000',
  'sold 20 sheets to Ravi 45000',
  'labour 8000',
];

type NavProp = NativeStackNavigationProp<AppStackParamList>;

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<NavProp>();
  const [entryText, setEntryText] = useState('');
  const [parsing, setParsing] = useState(false);
  const parsingRef = useRef(false);
  const [parseError, setParseError] = useState<{
    message: string;
    canRetry: boolean;
    isNetwork: boolean;
  } | null>(null);
  const [parsedDraft, setParsedDraft] = useState<ParsedEntry | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [queuedEntries, setQueuedEntries] = useState<QueuedConfirmEntry[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [dailySummary, setDailySummary] = useState<DailyReportResponse | null>(null);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardError, setDashboardError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoadingDashboard(true);
    }
    setDashboardError(null);

    try {
      const today = getTodayISTDate();
      const [report, txPage, activeCategories] = await Promise.all([
        fetchDailyReport(today),
        fetchRecentTransactions(10),
        fetchCategories(),
      ]);
      setDailySummary(report);
      setRecentTransactions(txPage.data);
      setCategories(activeCategories);
    } catch (err) {
      setDashboardError({
        message: getErrorMessage(err, 'Unable to load today’s summary.'),
        isNetwork: isNetworkError(err),
      });
    } finally {
      setLoadingDashboard(false);
      setRefreshing(false);
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const pending = await getQueuedEntries();
    setQueuedEntries(pending);
    if (pending.length === 0) return;

    setSyncingQueue(true);
    try {
      const result = await syncQueuedEntries();
      const remaining = await getQueuedEntries();
      setQueuedEntries(remaining);
      if (result.syncedCount > 0) {
        setSavedNotice(
          `Synced ${result.syncedCount} queued ${result.syncedCount === 1 ? 'entry' : 'entries'}.`
        );
        void loadDashboard(true);
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [loadDashboard]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
      void syncOfflineQueue();
    }, [loadDashboard, syncOfflineQueue])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncOfflineQueue();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [syncOfflineQueue]);

  const handleParse = async () => {
    const trimmed = entryText.trim();
    if (!trimmed) {
      setParseError({
        message: 'Type an expense, sale, or payment first.',
        canRetry: false,
        isNetwork: false,
      });
      return;
    }
    if (parsingRef.current || parsing) return;

    parsingRef.current = true;
    setParseError(null);
    setSavedNotice(null);
    setParsing(true);
    try {
      const draft = await parseEntry(trimmed);
      setParsedDraft(draft);
    } catch (err) {
      const isNet = isNetworkError(err);
      const message = isNet
        ? getErrorMessage(err, 'Network error while parsing entry.')
        : `Could not parse entry: ${getErrorMessage(
            err,
            'AI parser is temporarily unavailable. Please try again.'
          )}`;
      setParseError({
        message,
        canRetry: true,
        isNetwork: isNet,
      });
    } finally {
      parsingRef.current = false;
      setParsing(false);
    }
  };

  const handleEntryConfirmed = (saved: Transaction) => {
    setParsedDraft(null);
    setEntryText('');
    setSavedNotice(
      `Saved ${TRANSACTION_TYPE_META[saved.type].label.toLowerCase()} for ${formatINR(saved.amount)}.`
    );
    void loadDashboard(true);
  };

  const handleEntryQueuedOffline = (queued: QueuedConfirmEntry) => {
    setParsedDraft(null);
    setEntryText('');
    setQueuedEntries((prev) => [...prev, queued]);
    setSavedNotice('Offline — entry queued and will sync when online.');
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void syncOfflineQueue();
              void loadDashboard(true);
            }}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Today's Summary */}
        <View style={styles.summaryCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Today&apos;s Summary</Text>
            <Text style={styles.dateBadge}>{formatShortDate(getTodayISTDate())}</Text>
          </View>

          {loadingDashboard && !dailySummary ? (
            <ActivityIndicator
              style={styles.loader}
              color={theme.colors.primary}
              testID="summary-loading"
            />
          ) : dashboardError && !dailySummary ? (
            <ErrorState
              testID="dashboard-error"
              retryTestID="retry-dashboard-button"
              message={dashboardError.message}
              isNetworkError={dashboardError.isNetwork}
              onRetry={() => void loadDashboard()}
            />
          ) : (
            <>
              <View style={styles.summaryGrid}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>Sales</Text>
                  <Text style={[styles.summaryValue, { color: theme.colors.success }]}>
                    {formatINR(dailySummary?.totalSales ?? 0)}
                  </Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>Expenses</Text>
                  <Text style={[styles.summaryValue, { color: theme.colors.danger }]}>
                    {formatINR(dailySummary?.totalExpenses ?? 0)}
                  </Text>
                </View>
              </View>
              {dashboardError ? (
                <ErrorBanner
                  testID="dashboard-refresh-error"
                  retryTestID="retry-dashboard-refresh-button"
                  message={dashboardError.message}
                  isNetworkError={dashboardError.isNetwork}
                  onRetry={() => void loadDashboard(true)}
                />
              ) : null}
            </>
          )}
        </View>

        {/* Add Entry Input */}
        <View style={styles.inputCard}>
          <Text style={styles.sectionTitle}>Add Entry</Text>
          <Text style={styles.helperText}>
            Type in plain English — amount, category, and party are detected automatically.
          </Text>

          <TextInput
            testID="entry-input"
            style={styles.textInput}
            value={entryText}
            onChangeText={(val) => {
              setEntryText(val);
              if (parseError) setParseError(null);
            }}
            placeholder="e.g. sold 20 sheets to Ravi 45000 paid 20000"
            placeholderTextColor={theme.colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            editable={!parsing}
          />

          <View style={styles.examplesRow}>
            {QUICK_EXAMPLES.map((example) => (
              <TouchableOpacity
                key={example}
                style={styles.exampleChip}
                onPress={() => {
                  setEntryText(example);
                  setParseError(null);
                }}
                disabled={parsing}
              >
                <Text style={styles.exampleChipText}>{example}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {parseError ? (
            <ErrorBanner
              testID="parse-error"
              retryTestID="retry-parse-button"
              message={parseError.message}
              isNetworkError={parseError.isNetwork}
              onRetry={parseError.canRetry ? () => void handleParse() : undefined}
            />
          ) : null}

          {savedNotice ? (
            <View style={styles.successBanner} testID="saved-notice">
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color={theme.colors.success}
              />
              <Text style={styles.successBannerText}>{savedNotice}</Text>
            </View>
          ) : null}

          {queuedEntries.length > 0 ? (
            <View style={styles.queueBanner} testID="offline-queue-banner">
              <View style={styles.queueBannerInfo}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={18}
                  color={theme.colors.warning}
                />
                <View style={styles.queueBannerTextWrap}>
                  <Text style={styles.queueBannerTitle}>
                    {queuedEntries.length}{' '}
                    {queuedEntries.length === 1 ? 'entry' : 'entries'} waiting to sync
                  </Text>
                  {queuedEntries.find((item) => item.lastError)?.lastError ? (
                    <Text style={styles.queueBannerError} numberOfLines={2}>
                      {queuedEntries.find((item) => item.lastError)?.lastError}
                    </Text>
                  ) : null}
                </View>
              </View>
              <TouchableOpacity
                testID="sync-queue-button"
                style={styles.syncButton}
                onPress={() => void syncOfflineQueue()}
                disabled={syncingQueue}
              >
                {syncingQueue ? (
                  <ActivityIndicator size="small" color={theme.colors.warning} />
                ) : (
                  <Text style={styles.syncButtonText}>Sync</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <TouchableOpacity
            testID="send-entry-button"
            style={[
              styles.sendButton,
              (parsing || !entryText.trim()) && styles.sendButtonDisabled,
            ]}
            onPress={() => void handleParse()}
            disabled={parsing || !entryText.trim()}
          >
            {parsing ? (
              <View style={styles.sendContent}>
                <ActivityIndicator color={theme.colors.white} size="small" />
                <Text style={styles.sendButtonText}>Parsing...</Text>
              </View>
            ) : (
              <View style={styles.sendContent}>
                <Ionicons name="send" size={16} color={theme.colors.white} />
                <Text style={styles.sendButtonText}>Parse Entry</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Recent Entries */}
        <View style={styles.recentSection}>
          <Text style={styles.sectionTitle}>Recent Entries</Text>

          {loadingDashboard && recentTransactions.length === 0 ? (
            <ActivityIndicator style={styles.loader} color={theme.colors.primary} />
          ) : dashboardError && recentTransactions.length === 0 ? (
            <ErrorState
              testID="recent-error"
              retryTestID="retry-recent-button"
              message={dashboardError.message}
              isNetworkError={dashboardError.isNetwork}
              onRetry={() => void loadDashboard()}
            />
          ) : recentTransactions.length === 0 ? (
            <EmptyState
              testID="recent-empty"
              icon="receipt-outline"
              title="No entries yet"
              description="Type an expense, sale, or payment above to add your first entry."
            />
          ) : (
            recentTransactions.map((tx) => {
              const meta = TRANSACTION_TYPE_META[tx.type];
              const pending = Math.max(0, tx.amount - tx.amountPaid);
              return (
                <TouchableOpacity
                  key={tx.id}
                  style={styles.txCard}
                  onPress={() =>
                    navigation.navigate('TransactionDetail', {
                      transactionId: tx.id,
                      initialTransaction: tx,
                    })
                  }
                >
                  <View style={styles.txLeft}>
                    <View style={[styles.typeBadge, { backgroundColor: meta.bg }]}>
                      <Text style={[styles.typeBadgeText, { color: meta.color }]}>
                        {meta.label}
                      </Text>
                    </View>
                    <Text style={styles.txTitle} numberOfLines={1}>
                      {tx.itemName || tx.rawText}
                    </Text>
                    <Text style={styles.txDate}>{formatShortDate(tx.date)}</Text>
                  </View>
                  <View style={styles.txRight}>
                    <Text style={styles.txAmount}>{formatINR(tx.amount)}</Text>
                    {pending > 0 ? (
                      <Text style={styles.txPending}>
                        Pending {formatINR(pending)}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      <ConfirmEntrySheet
        draft={parsedDraft}
        categories={categories}
        onCancel={() => setParsedDraft(null)}
        onConfirmed={handleEntryConfirmed}
        onQueuedOffline={handleEntryQueuedOffline}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  summaryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    ...theme.typography.subheading,
  },
  dateBadge: {
    ...theme.typography.caption,
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.radii.sm,
  },
  summaryGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryItem: {
    flex: 1,
  },
  summaryDivider: {
    width: 1,
    height: 36,
    backgroundColor: theme.colors.border,
    marginHorizontal: theme.spacing.md,
  },
  summaryLabel: {
    ...theme.typography.caption,
    marginBottom: 2,
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: '700',
  },
  inputCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  helperText: {
    ...theme.typography.caption,
  },
  textInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    minHeight: 88,
    fontSize: 16,
    color: theme.colors.text,
  },
  examplesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  exampleChip: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radii.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
  },
  exampleChipText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  errorBannerText: {
    flex: 1,
    color: theme.colors.danger,
    fontSize: 13,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.successBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  successBannerText: {
    flex: 1,
    color: theme.colors.success,
    fontSize: 13,
    fontWeight: '600',
  },
  sendButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md + 2,
    alignItems: 'center',
    marginTop: theme.spacing.xs,
  },
  sendButtonDisabled: {
    opacity: 0.6,
  },
  sendContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  sendButtonText: {
    color: theme.colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  draftCard: {
    backgroundColor: theme.colors.primaryLight,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    gap: theme.spacing.xs,
  },
  draftRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  draftLabel: {
    ...theme.typography.caption,
  },
  draftValue: {
    ...theme.typography.body,
    fontWeight: '600',
  },
  clarificationBox: {
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.warningBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.sm,
  },
  clarificationText: {
    color: theme.colors.warning,
    fontSize: 13,
  },
  recentSection: {
    gap: theme.spacing.sm,
  },
  txCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txLeft: {
    flex: 1,
    marginRight: theme.spacing.md,
    gap: 2,
  },
  typeBadge: {
    alignSelf: 'flex-start',
    borderRadius: theme.radii.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    marginBottom: 2,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  txTitle: {
    ...theme.typography.body,
    fontWeight: '500',
  },
  txDate: {
    ...theme.typography.caption,
    fontSize: 12,
  },
  txRight: {
    alignItems: 'flex-end',
  },
  txAmount: {
    ...theme.typography.subheading,
  },
  txPending: {
    fontSize: 12,
    color: theme.colors.warning,
    fontWeight: '500',
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    padding: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  emptyText: {
    ...theme.typography.caption,
    textAlign: 'center',
  },
  loader: {
    marginVertical: theme.spacing.md,
  },
  inlineError: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    flex: 1,
  },
  retryLink: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  queueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.warningBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.sm,
  },
  queueBannerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  queueBannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  queueBannerTitle: {
    color: theme.colors.warning,
    fontSize: 13,
    fontWeight: '600',
  },
  queueBannerError: {
    color: theme.colors.danger,
    fontSize: 12,
  },
  syncButton: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.warning,
    minWidth: 52,
    alignItems: 'center',
  },
  syncButtonText: {
    color: theme.colors.warning,
    fontSize: 12,
    fontWeight: '700',
  },
});
