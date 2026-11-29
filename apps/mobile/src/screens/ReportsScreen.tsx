import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  CategoryWiseReportResponse,
  DailyReportResponse,
  MonthlyReportDay,
  MonthlyReportResponse,
  Transaction,
} from '@plywood/shared-types';
import { ErrorState } from '../components/StateViews';
import { AppStackParamList } from '../navigation/types';
import {
  exportReportPdf,
  fetchCategoryWiseReport,
  fetchDailyReport,
  fetchMonthlyReport,
} from '../services/reportsApi';
import {
  formatDisplayDate,
  formatDisplayMonth,
  formatShortDayLabel,
  getCurrentISTMonth,
  getMonthDateRange,
  getTodayISTDate,
  shiftISODate,
  shiftMonth,
} from '../services/reportsHelpers';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';
import { TRANSACTION_TYPE_META } from '../utils/transactionMeta';

type ReportMode = 'daily' | 'monthly';
type NavProp = NativeStackNavigationProp<AppStackParamList>;

export const ReportsScreen: React.FC = () => {
  const navigation = useNavigation<NavProp>();

  const todayDate = useMemo(() => getTodayISTDate(), []);
  const currentMonth = useMemo(() => getCurrentISTMonth(), []);

  const [mode, setMode] = useState<ReportMode>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [showAllMonthDays, setShowAllMonthDays] = useState(false);

  const [dailyReport, setDailyReport] = useState<DailyReportResponse | null>(
    null
  );
  const [monthlyReport, setMonthlyReport] =
    useState<MonthlyReportResponse | null>(null);
  const [categoryReport, setCategoryReport] =
    useState<CategoryWiseReportResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const loadReports = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        if (mode === 'daily') {
          const [daily, categories] = await Promise.all([
            fetchDailyReport(selectedDate),
            fetchCategoryWiseReport(selectedDate, selectedDate),
          ]);
          setDailyReport(daily);
          setCategoryReport(categories);
        } else {
          const { from, to } = getMonthDateRange(selectedMonth);
          const [monthly, categories] = await Promise.all([
            fetchMonthlyReport(selectedMonth),
            fetchCategoryWiseReport(from, to),
          ]);
          setMonthlyReport(monthly);
          setCategoryReport(categories);
        }
      } catch (err) {
        setError({
          message: getErrorMessage(err, 'Unable to load reports.'),
          isNetwork: isNetworkError(err),
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [mode, selectedDate, selectedMonth]
  );

  useFocusEffect(
    useCallback(() => {
      void loadReports();
    }, [loadReports])
  );

  const handlePrevPeriod = () => {
    setExportNotice(null);
    if (mode === 'daily') {
      setSelectedDate((prev) => shiftISODate(prev, -1));
    } else {
      setSelectedMonth((prev) => shiftMonth(prev, -1));
    }
  };

  const handleNextPeriod = () => {
    setExportNotice(null);
    if (mode === 'daily') {
      setSelectedDate((prev) => shiftISODate(prev, 1));
    } else {
      setSelectedMonth((prev) => shiftMonth(prev, 1));
    }
  };

  const handleResetToCurrent = () => {
    setExportNotice(null);
    if (mode === 'daily') {
      setSelectedDate(todayDate);
    } else {
      setSelectedMonth(currentMonth);
    }
  };

  const handleExportPdf = async () => {
    if (exportingRef.current || exporting) return;
    exportingRef.current = true;
    setExporting(true);
    setExportNotice(null);

    try {
      const result = await exportReportPdf(
        mode === 'daily'
          ? { type: 'daily', date: selectedDate }
          : { type: 'monthly', month: selectedMonth }
      );
      setExportNotice(`Exported ${result.filename}`);
    } catch (err) {
      Alert.alert(
        'PDF Export Failed',
        getErrorMessage(err, 'Failed to export PDF.')
      );
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const handleSelectDayFromMonthly = (day: MonthlyReportDay) => {
    setSelectedDate(day.date);
    setMode('daily');
  };

  const activeSummary = mode === 'daily' ? dailyReport : monthlyReport;
  const isCurrentPeriod =
    mode === 'daily'
      ? selectedDate === todayDate
      : selectedMonth === currentMonth;

  const periodLabel =
    mode === 'daily'
      ? formatDisplayDate(selectedDate, todayDate)
      : formatDisplayMonth(selectedMonth);

  const visibleMonthDays = useMemo(() => {
    if (!monthlyReport) return [];
    if (showAllMonthDays) return monthlyReport.dailyBreakdown;
    return monthlyReport.dailyBreakdown.filter(
      (d) => d.totalSales > 0 || d.totalExpenses > 0
    );
  }, [monthlyReport, showAllMonthDays]);

  const renderTransactionRow = (tx: Transaction) => {
    const meta = TRANSACTION_TYPE_META[tx.type];
    const primaryLabel = tx.itemName || tx.rawText || meta.label;
    const qtyLabel =
      tx.quantity != null
        ? `${tx.quantity}${tx.unit ? ` ${tx.unit}` : ''}`
        : null;
    const secondaryParts = [
      meta.label,
      qtyLabel,
      tx.notes && tx.notes !== primaryLabel ? tx.notes : null,
    ].filter(Boolean);

    const pending = Math.max(0, tx.amount - tx.amountPaid);

    return (
      <TouchableOpacity
        key={tx.id}
        style={styles.txRow}
        onPress={() =>
          navigation.navigate('TransactionDetail', {
            transactionId: tx.id,
            initialTransaction: tx,
          })
        }
        activeOpacity={0.7}
      >
        <View style={styles.txLeft}>
          <View style={[styles.typeBadge, { backgroundColor: meta.bg }]}>
            <Text style={[styles.typeBadgeText, { color: meta.color }]}>
              {meta.label}
            </Text>
          </View>
          <View style={styles.txTextGroup}>
            <Text style={styles.txTitle} numberOfLines={1}>
              {primaryLabel}
            </Text>
            <Text style={styles.txSubtitle} numberOfLines={1}>
              {secondaryParts.join(' · ')}
            </Text>
          </View>
        </View>
        <View style={styles.txRight}>
          <Text style={[styles.txAmount, { color: meta.color }]}>
            {formatINR(tx.amount)}
          </Text>
          {pending > 0 && (
            <Text style={styles.txPending}>Due {formatINR(pending)}</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadReports(true)}
          tintColor={theme.colors.primary}
        />
      }
    >
      {/* Mode Switcher */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[
            styles.modeButton,
            mode === 'daily' && styles.modeButtonActive,
          ]}
          onPress={() => {
            setExportNotice(null);
            setMode('daily');
          }}
        >
          <Text
            style={[
              styles.modeButtonText,
              mode === 'daily' && styles.modeButtonTextActive,
            ]}
          >
            Daily P&L
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modeButton,
            mode === 'monthly' && styles.modeButtonActive,
          ]}
          onPress={() => {
            setExportNotice(null);
            setMode('monthly');
          }}
        >
          <Text
            style={[
              styles.modeButtonText,
              mode === 'monthly' && styles.modeButtonTextActive,
            ]}
          >
            Monthly P&L
          </Text>
        </TouchableOpacity>
      </View>

      {/* Period Navigator */}
      <View style={styles.periodCard}>
        <TouchableOpacity
          style={styles.navIconButton}
          onPress={handlePrevPeriod}
          accessibilityLabel="Previous period"
        >
          <Ionicons
            name="chevron-back"
            size={20}
            color={theme.colors.text}
          />
        </TouchableOpacity>

        <View style={styles.periodCenter}>
          <Text style={styles.periodText}>{periodLabel}</Text>
          {!isCurrentPeriod && (
            <TouchableOpacity
              onPress={handleResetToCurrent}
              style={styles.todayChip}
            >
              <Text style={styles.todayChipText}>
                {mode === 'daily' ? 'Jump to Today' : 'This Month'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={styles.navIconButton}
          onPress={handleNextPeriod}
          accessibilityLabel="Next period"
        >
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.colors.text}
          />
        </TouchableOpacity>
      </View>

      {/* Export PDF Button */}
      <TouchableOpacity
        style={[styles.exportButton, exporting && styles.exportButtonDisabled]}
        onPress={() => void handleExportPdf()}
        disabled={exporting || loading}
        activeOpacity={0.8}
      >
        {exporting ? (
          <ActivityIndicator size="small" color={theme.colors.white} />
        ) : (
          <Ionicons
            name="share-outline"
            size={18}
            color={theme.colors.white}
          />
        )}
        <Text style={styles.exportButtonText}>
          {exporting
            ? 'Generating PDF...'
            : `Export ${mode === 'daily' ? 'Daily' : 'Monthly'} PDF`}
        </Text>
      </TouchableOpacity>

      {exportNotice && (
        <View style={styles.noticeBanner}>
          <Ionicons
            name="checkmark-circle-outline"
            size={16}
            color={theme.colors.success}
          />
          <Text style={styles.noticeText}>{exportNotice}</Text>
        </View>
      )}

      {error ? (
        <ErrorState
          testID="reports-error"
          retryTestID="retry-reports-button"
          message={error.message}
          isNetworkError={error.isNetwork}
          onRetry={() => void loadReports()}
        />
      ) : loading && !activeSummary ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading report...</Text>
        </View>
      ) : (
        <>
          {/* P&L Summary Card */}
          {activeSummary && (
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>Profit & Loss</Text>

              <View style={styles.profitBox}>
                <Text style={styles.profitLabel}>Net Profit</Text>
                <Text
                  style={[
                    styles.profitValue,
                    {
                      color:
                        activeSummary.profit >= 0
                          ? theme.colors.success
                          : theme.colors.danger,
                    },
                  ]}
                >
                  {formatINR(activeSummary.profit)}
                </Text>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Total Sales</Text>
                  <Text
                    style={[
                      styles.metricValue,
                      { color: theme.colors.success },
                    ]}
                  >
                    {formatINR(activeSummary.totalSales)}
                  </Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Total Expenses</Text>
                  <Text
                    style={[styles.metricValue, { color: theme.colors.danger }]}
                  >
                    {formatINR(activeSummary.totalExpenses)}
                  </Text>
                </View>
              </View>

              <View style={styles.horizontalDivider} />

              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Pending to Receive</Text>
                  <Text
                    style={[styles.metricValue, { color: theme.colors.info }]}
                  >
                    {formatINR(activeSummary.pendingToReceive)}
                  </Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Pending to Pay</Text>
                  <Text
                    style={[
                      styles.metricValue,
                      { color: theme.colors.warning },
                    ]}
                  >
                    {formatINR(activeSummary.pendingToPay)}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Category-Wise Expense Breakdown */}
          {categoryReport && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.sectionLabel}>Category Breakdown</Text>
                <Text style={styles.rangeCaption}>
                  {categoryReport.from === categoryReport.to
                    ? formatShortDayLabel(categoryReport.from)
                    : `${formatShortDayLabel(categoryReport.from)} – ${formatShortDayLabel(categoryReport.to)}`}
                </Text>
              </View>

              {categoryReport.categories.length === 0 ? (
                <Text style={styles.emptyText}>
                  No expenses recorded for this period.
                </Text>
              ) : (
                <>
                  {categoryReport.categories.map((cat) => (
                    <View key={cat.categoryId} style={styles.categoryItem}>
                      <View style={styles.categoryTopRow}>
                        <Text style={styles.categoryName}>
                          {cat.categoryName}
                        </Text>
                        <Text style={styles.categoryAmount}>
                          {formatINR(cat.total)}{' '}
                          <Text style={styles.categoryPct}>
                            ({cat.percentage.toFixed(1)}%)
                          </Text>
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.min(
                                100,
                                Math.max(2, cat.percentage)
                              )}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ))}

                  <View style={styles.categoryTotalRow}>
                    <Text style={styles.categoryTotalLabel}>Total Expenses</Text>
                    <Text style={styles.categoryTotalValue}>
                      {formatINR(categoryReport.totalExpenses)}
                    </Text>
                  </View>
                </>
              )}
            </View>
          )}

          {/* Daily Mode: Transactions */}
          {mode === 'daily' && dailyReport && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.sectionLabel}>
                  Day&apos;s Transactions ({dailyReport.transactions.length})
                </Text>
              </View>
              {dailyReport.transactions.length === 0 ? (
                <Text style={styles.emptyText}>
                  No transactions recorded on this day.
                </Text>
              ) : (
                dailyReport.transactions.map(renderTransactionRow)
              )}
            </View>
          )}

          {/* Monthly Mode: Day-by-Day Breakdown */}
          {mode === 'monthly' && monthlyReport && (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.sectionLabel}>Day-by-Day Breakdown</Text>
                <TouchableOpacity
                  onPress={() => setShowAllMonthDays((prev) => !prev)}
                >
                  <Text style={styles.toggleLink}>
                    {showAllMonthDays ? 'Active days only' : 'Show all days'}
                  </Text>
                </TouchableOpacity>
              </View>

              {visibleMonthDays.length === 0 ? (
                <Text style={styles.emptyText}>
                  No sales or expenses recorded this month.
                </Text>
              ) : (
                visibleMonthDays.map((day) => (
                  <TouchableOpacity
                    key={day.date}
                    style={styles.dayRow}
                    onPress={() => handleSelectDayFromMonthly(day)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.dayDate}>
                      {formatShortDayLabel(day.date)}
                    </Text>
                    <View style={styles.dayStats}>
                      <Text
                        style={[
                          styles.dayStatText,
                          { color: theme.colors.success },
                        ]}
                      >
                        +{formatINR(day.totalSales)}
                      </Text>
                      <Text
                        style={[
                          styles.dayStatText,
                          { color: theme.colors.danger },
                        ]}
                      >
                        -{formatINR(day.totalExpenses)}
                      </Text>
                      <Text
                        style={[
                          styles.dayProfitText,
                          {
                            color:
                              day.profit >= 0
                                ? theme.colors.text
                                : theme.colors.danger,
                          },
                        ]}
                      >
                        {formatINR(day.profit)}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={theme.colors.textMuted}
                    />
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radii.md,
    padding: 4,
    gap: 4,
  },
  modeButton: {
    flex: 1,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.radii.sm + 2,
    alignItems: 'center',
  },
  modeButtonActive: {
    backgroundColor: theme.colors.surface,
  },
  modeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  modeButtonTextActive: {
    color: theme.colors.primary,
  },
  periodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
  },
  navIconButton: {
    padding: theme.spacing.sm,
    borderRadius: theme.radii.sm,
  },
  periodCenter: {
    alignItems: 'center',
    gap: 4,
  },
  periodText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  todayChip: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.radii.full,
  },
  todayChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
  },
  exportButtonDisabled: {
    opacity: 0.65,
  },
  exportButtonText: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: '600',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.successBg,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  noticeText: {
    color: theme.colors.success,
    fontSize: 13,
    fontWeight: '600',
  },
  loadingBox: {
    paddingVertical: theme.spacing.xxl,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  loadingText: {
    ...theme.typography.caption,
  },
  errorCard: {
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.md,
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 14,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radii.sm,
  },
  retryText: {
    color: theme.colors.danger,
    fontWeight: '600',
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    ...theme.typography.label,
  },
  rangeCaption: {
    ...theme.typography.caption,
  },
  toggleLink: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  profitBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  profitLabel: {
    ...theme.typography.caption,
  },
  profitValue: {
    fontSize: 26,
    fontWeight: '700',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  metricDivider: {
    width: 1,
    height: 36,
    backgroundColor: theme.colors.border,
  },
  horizontalDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
  },
  metricLabel: {
    ...theme.typography.caption,
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  categoryItem: {
    gap: 6,
  },
  categoryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  categoryAmount: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  categoryPct: {
    fontWeight: '400',
    color: theme.colors.textSecondary,
    fontSize: 13,
  },
  progressTrack: {
    height: 6,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.full,
  },
  categoryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  categoryTotalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  categoryTotalValue: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.danger,
  },
  emptyText: {
    ...theme.typography.caption,
    textAlign: 'center',
    paddingVertical: theme.spacing.md,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  txLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  typeBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
    borderRadius: theme.radii.sm,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  txTextGroup: {
    flex: 1,
    gap: 2,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  txSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  txRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  txPending: {
    fontSize: 11,
    color: theme.colors.warning,
    fontWeight: '600',
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  dayDate: {
    width: 56,
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  dayStats: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.md,
  },
  dayStatText: {
    fontSize: 12,
    fontWeight: '600',
  },
  dayProfitText: {
    fontSize: 13,
    fontWeight: '700',
    minWidth: 68,
    textAlign: 'right',
  },
});
