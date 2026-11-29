import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Transaction } from '@plywood/shared-types';
import { AppStackParamList } from '../navigation/types';
import { ApiError } from '../services/apiClient';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';
import {
  formatShortDate,
  TRANSACTION_TYPE_META,
} from '../utils/transactionMeta';
import { EmptyState, ErrorBanner, ErrorState } from './StateViews';

export interface PartySummary {
  id: string;
  name: string;
  phone?: string | null;
  balance: number;
}

export interface PartyLedgerViewProps {
  partyKind: 'customer' | 'supplier';
  partyId: string;
  fetchLedger: (
    id: string
  ) => Promise<{ party: PartySummary; transactions: Transaction[] }>;
  updateParty: (
    id: string,
    payload: { name?: string; phone?: string | null }
  ) => Promise<PartySummary>;
}

type NavProp = NativeStackNavigationProp<AppStackParamList>;

export const PartyLedgerView: React.FC<PartyLedgerViewProps> = ({
  partyKind,
  partyId,
  fetchLedger,
  updateParty,
}) => {
  const navigation = useNavigation<NavProp>();

  const [party, setParty] = useState<PartySummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadLedger = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else if (!party) {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await fetchLedger(partyId);
        setParty(res.party);
        setTransactions(res.transactions);
      } catch (err) {
        setError({
          message: getErrorMessage(err, `Unable to load ${partyKind} ledger.`),
          isNetwork: isNetworkError(err),
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [partyId, partyKind, fetchLedger]
  );

  useFocusEffect(
    useCallback(() => {
      void loadLedger();
    }, [loadLedger])
  );

  const openEditModal = () => {
    if (!party) return;
    setEditName(party.name);
    setEditPhone(party.phone ?? '');
    setEditError(null);
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError('Name is required.');
      return;
    }
    if (savingRef.current || saving) return;

    savingRef.current = true;
    setSaving(true);
    setEditError(null);
    try {
      const updated = await updateParty(partyId, {
        name: trimmedName,
        phone: editPhone.trim() || null,
      });
      setParty(updated);
      setShowEditModal(false);
    } catch (err) {
      setEditError(
        err instanceof ApiError ? err.message : `Unable to update ${partyKind}.`
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const balanceLabel =
    partyKind === 'customer' ? 'Pending to Receive' : 'Amount Owed';
  const balance = party?.balance ?? 0;
  const balanceColor =
    balance > 0
      ? partyKind === 'customer'
        ? theme.colors.success
        : theme.colors.danger
      : theme.colors.textSecondary;

  if (loading && !party) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (error && !party) {
    return (
      <View style={styles.center}>
        <ErrorState
          testID="party-ledger-error"
          retryTestID="retry-party-ledger-button"
          message={error.message}
          isNetworkError={error.isNetwork}
          onRetry={() => void loadLedger()}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={transactions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadLedger(true)}
            tintColor={theme.colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerWrapper}>
            <View style={styles.summaryCard}>
              <View style={styles.partyTopRow}>
                <View style={styles.partyInfo}>
                  <Text style={styles.partyName}>{party?.name}</Text>
                  {party?.phone ? (
                    <Text style={styles.partyPhone}>{party.phone}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  testID="edit-party-button"
                  style={styles.editIconBtn}
                  onPress={openEditModal}
                >
                  <Ionicons
                    name="create-outline"
                    size={18}
                    color={theme.colors.primary}
                  />
                  <Text style={styles.editBtnText}>Edit</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.balanceBox}>
                <Text style={styles.balanceLabel}>{balanceLabel}</Text>
                <Text
                  testID="party-balance-value"
                  style={[styles.balanceValue, { color: balanceColor }]}
                >
                  {formatINR(balance)}
                </Text>
              </View>
            </View>

            {error ? (
              <ErrorBanner
                testID="party-ledger-error-banner"
                retryTestID="retry-party-ledger-banner-button"
                message={error.message}
                isNetworkError={error.isNetwork}
                onRetry={() => void loadLedger(true)}
              />
            ) : null}

            <Text style={styles.sectionTitle}>
              Ledger ({transactions.length})
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const meta = TRANSACTION_TYPE_META[item.type];
          const pending = Math.max(0, item.amount - item.amountPaid);
          return (
            <TouchableOpacity
              testID={`ledger-tx-${item.id}`}
              style={styles.txCard}
              onPress={() =>
                navigation.navigate('TransactionDetail', {
                  transactionId: item.id,
                  initialTransaction: item,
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
                  {item.itemName || item.rawText}
                </Text>
                <Text style={styles.txDate}>{formatShortDate(item.date)}</Text>
              </View>
              <View style={styles.txRight}>
                <Text style={styles.txAmount}>{formatINR(item.amount)}</Text>
                {pending > 0 ? (
                  <Text style={styles.txPending}>
                    Pending {formatINR(pending)}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            testID="party-ledger-empty"
            icon="document-text-outline"
            title="No transactions yet"
            description="Transactions with this party will appear here."
          />
        }
      />

      <Modal
        visible={showEditModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowEditModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Edit {partyKind === 'customer' ? 'Customer' : 'Supplier'}
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                style={styles.input}
                value={editName}
                onChangeText={setEditName}
                placeholder="Name"
                editable={!saving}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Phone (optional)</Text>
              <TextInput
                style={styles.input}
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="Phone number"
                keyboardType="phone-pad"
                editable={!saving}
              />
            </View>

            {editError ? (
              <Text style={styles.errorText}>{editError}</Text>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowEditModal(false)}
                disabled={saving}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, saving && styles.buttonDisabled]}
                onPress={() => void handleSaveEdit()}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  listContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.xxl,
  },
  headerWrapper: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xs,
  },
  summaryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.md,
  },
  partyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  partyInfo: {
    flex: 1,
    gap: 2,
  },
  partyName: {
    ...theme.typography.heading,
  },
  partyPhone: {
    ...theme.typography.caption,
  },
  editIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.radii.sm,
  },
  editBtnText: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  balanceBox: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  balanceLabel: {
    ...theme.typography.caption,
  },
  balanceValue: {
    fontSize: 24,
    fontWeight: '700',
    marginTop: 2,
  },
  sectionTitle: {
    ...theme.typography.subheading,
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
  },
  errorBanner: {
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
  },
  retryLink: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 25, 23, 0.45)',
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  modalTitle: {
    ...theme.typography.heading,
  },
  fieldGroup: {
    gap: theme.spacing.xs,
  },
  fieldLabel: {
    ...theme.typography.label,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    fontSize: 15,
    color: theme.colors.text,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  cancelButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  saveButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.white,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
