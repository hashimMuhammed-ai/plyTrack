import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Category,
  CustomerWithBalance,
  SupplierWithBalance,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';
import { computePaymentSummary } from '../components/confirmEntryHelpers';
import { ErrorBanner, ErrorState } from '../components/StateViews';
import { validateAndBuildUpdatePayload } from '../components/transactionUpdateHelpers';
import { AppStackParamList } from '../navigation/types';
import { fetchCategories } from '../services/entriesApi';
import {
  deleteTransaction,
  fetchCustomers,
  fetchSuppliers,
  fetchTransaction,
  updateTransaction,
} from '../services/transactionsApi';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';
import {
  formatShortDate,
  TRANSACTION_TYPE_META,
} from '../utils/transactionMeta';

type DetailRouteProp = RouteProp<AppStackParamList, 'TransactionDetail'>;
type NavProp = NativeStackNavigationProp<AppStackParamList>;

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: TransactionType.EXPENSE, label: 'Expense' },
  { value: TransactionType.SALE, label: 'Sale' },
  { value: TransactionType.PAYMENT_RECEIVED, label: 'Received' },
  { value: TransactionType.PAYMENT_MADE, label: 'Paid' },
];

export const TransactionDetailScreen: React.FC = () => {
  const route = useRoute<DetailRouteProp>();
  const navigation = useNavigation<NavProp>();
  const { transactionId, initialTransaction } = route.params;

  const [transaction, setTransaction] = useState<Transaction | null>(
    initialTransaction ?? null
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierWithBalance[]>([]);

  const [loading, setLoading] = useState(!initialTransaction);
  const [loadError, setLoadError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Edit form state
  const [type, setType] = useState<TransactionType>(TransactionType.EXPENSE);
  const [amountText, setAmountText] = useState('');
  const [amountPaidText, setAmountPaidText] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');

  const populateForm = useCallback((tx: Transaction) => {
    setType(tx.type);
    setAmountText(String(tx.amount));
    setAmountPaidText(String(tx.amountPaid));
    setCategoryId(tx.categoryId ?? null);
    setCustomerId(tx.customerId ?? null);
    setSupplierId(tx.supplierId ?? null);
    setItemName(tx.itemName ?? '');
    setQuantityText(tx.quantity !== null && tx.quantity !== undefined ? String(tx.quantity) : '');
    setUnit(tx.unit ?? '');
    setDate(tx.date.split('T')[0] ?? tx.date);
    setNotes(tx.notes ?? '');
  }, []);

  const loadData = useCallback(async () => {
    if (!transaction) setLoading(true);
    setLoadError(null);
    try {
      const [tx, cats, custs, sups] = await Promise.all([
        fetchTransaction(transactionId),
        fetchCategories(),
        fetchCustomers(),
        fetchSuppliers(),
      ]);
      setTransaction(tx);
      setCategories(cats);
      setCustomers(custs);
      setSuppliers(sups);
      populateForm(tx);
    } catch (err) {
      setLoadError({
        message: getErrorMessage(err, 'Unable to load transaction.'),
        isNetwork: isNetworkError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [transactionId, populateForm]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const categoryName = useMemo(
    () => categories.find((c) => c.id === transaction?.categoryId)?.name,
    [categories, transaction?.categoryId]
  );
  const customerName = useMemo(
    () => customers.find((c) => c.id === transaction?.customerId)?.name,
    [customers, transaction?.customerId]
  );
  const supplierName = useMemo(
    () => suppliers.find((s) => s.id === transaction?.supplierId)?.name,
    [suppliers, transaction?.supplierId]
  );

  const isPaymentType =
    type === TransactionType.PAYMENT_RECEIVED ||
    type === TransactionType.PAYMENT_MADE;
  const { amountPaid: editPaid, pending: editPending } = useMemo(
    () => computePaymentSummary(type, amountText, amountPaidText),
    [type, amountText, amountPaidText]
  );

  const handleSave = async () => {
    if (savingRef.current || saving || !transaction) return;
    const { payload, error } = validateAndBuildUpdatePayload({
      type,
      amountText,
      amountPaidText,
      categoryId,
      customerId,
      supplierId,
      itemName,
      quantityText,
      unit,
      date,
      notes,
    });
    if (error || !payload) {
      setActionError(error ?? 'Invalid fields.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setActionError(null);
    try {
      const updated = await updateTransaction(transaction.id, payload);
      setTransaction(updated);
      populateForm(updated);
      setEditing(false);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to update transaction.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (deletingRef.current || deleting || !transaction) return;
    deletingRef.current = true;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteTransaction(transaction.id);
      setShowDeleteConfirm(false);
      navigation.goBack();
    } catch (err) {
      setShowDeleteConfirm(false);
      setActionError(getErrorMessage(err, 'Failed to delete transaction.'));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  if (loading && !transaction) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (loadError && !transaction) {
    return (
      <View style={styles.center}>
        <ErrorState
          testID="detail-load-error"
          retryTestID="retry-detail-button"
          message={loadError.message}
          isNetworkError={loadError.isNetwork}
          onRetry={() => void loadData()}
        />
      </View>
    );
  }

  if (!transaction) return null;

  const meta = TRANSACTION_TYPE_META[transaction.type];
  const pending = Math.max(0, transaction.amount - transaction.amountPaid);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {loadError ? (
          <ErrorBanner
            testID="detail-refresh-error"
            retryTestID="retry-detail-refresh-button"
            message={loadError.message}
            isNetworkError={loadError.isNetwork}
            onRetry={() => void loadData()}
          />
        ) : null}

        {actionError ? (
          <View style={styles.errorBanner} testID="detail-error-banner">
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={theme.colors.danger}
            />
            <Text style={styles.errorText}>{actionError}</Text>
          </View>
        ) : null}

        {!editing ? (
          /* VIEW MODE */
          <View style={styles.card}>
            <View style={styles.viewHeader}>
              <View style={[styles.typeBadge, { backgroundColor: meta.bg }]}>
                <Text style={[styles.typeBadgeText, { color: meta.color }]}>
                  {meta.label}
                </Text>
              </View>
              <Text style={styles.dateText}>
                {formatShortDate(transaction.date)}
              </Text>
            </View>

            <Text style={styles.amountHero}>{formatINR(transaction.amount)}</Text>

            <View style={styles.paymentSummaryCard}>
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Paid</Text>
                <Text
                  style={[
                    styles.paymentSummaryValue,
                    { color: theme.colors.success },
                  ]}
                >
                  {formatINR(transaction.amountPaid)}
                </Text>
              </View>
              <View style={styles.paymentDivider} />
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Pending</Text>
                <Text
                  style={[
                    styles.paymentSummaryValue,
                    {
                      color:
                        pending > 0
                          ? theme.colors.warning
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {formatINR(pending)}
                </Text>
              </View>
            </View>

            {categoryName ? (
              <DetailRow label="Category" value={categoryName} />
            ) : null}
            {customerName ? (
              <DetailRow label="Customer" value={customerName} />
            ) : null}
            {supplierName ? (
              <DetailRow label="Supplier" value={supplierName} />
            ) : null}
            {transaction.itemName ? (
              <DetailRow
                label="Item"
                value={`${transaction.itemName}${
                  transaction.quantity
                    ? ` (${transaction.quantity}${
                        transaction.unit ? ` ${transaction.unit}` : ''
                      })`
                    : ''
                }`}
              />
            ) : null}
            {transaction.notes ? (
              <DetailRow label="Notes" value={transaction.notes} />
            ) : null}
            <DetailRow label="Original Text" value={transaction.rawText} />

            <View style={styles.actionRow}>
              <TouchableOpacity
                testID="edit-transaction-button"
                style={styles.editButton}
                onPress={() => {
                  populateForm(transaction);
                  setActionError(null);
                  setEditing(true);
                }}
              >
                <Ionicons
                  name="create-outline"
                  size={18}
                  color={theme.colors.primary}
                />
                <Text style={styles.editButtonText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="delete-transaction-button"
                style={styles.deleteButton}
                onPress={() => setShowDeleteConfirm(true)}
              >
                <Ionicons
                  name="trash-outline"
                  size={18}
                  color={theme.colors.danger}
                />
                <Text style={styles.deleteButtonText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          /* EDIT MODE */
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Edit Transaction</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.chipRow}>
                {TYPE_OPTIONS.map((opt) => {
                  const selected = type === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => {
                        setType(opt.value);
                        if (
                          opt.value === TransactionType.EXPENSE &&
                          !categoryId &&
                          categories.length > 0
                        ) {
                          setCategoryId(categories[0].id);
                        }
                        if (
                          opt.value === TransactionType.PAYMENT_RECEIVED ||
                          opt.value === TransactionType.PAYMENT_MADE
                        ) {
                          setAmountPaidText(amountText);
                        }
                      }}
                      disabled={saving}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelected,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {type === TransactionType.EXPENSE ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Category</Text>
                <View style={styles.chipRow}>
                  {categories.map((cat) => {
                    const selected = categoryId === cat.id;
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setCategoryId(cat.id)}
                        disabled={saving}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextSelected,
                          ]}
                        >
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {type === TransactionType.SALE ||
            type === TransactionType.PAYMENT_RECEIVED ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Customer</Text>
                <View style={styles.chipRow}>
                  {type === TransactionType.SALE ? (
                    <TouchableOpacity
                      style={[styles.chip, !customerId && styles.chipSelected]}
                      onPress={() => setCustomerId(null)}
                      disabled={saving}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          !customerId && styles.chipTextSelected,
                        ]}
                      >
                        None
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  {customers.map((c) => {
                    const selected = customerId === c.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setCustomerId(c.id)}
                        disabled={saving}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextSelected,
                          ]}
                        >
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {type === TransactionType.EXPENSE ||
            type === TransactionType.PAYMENT_MADE ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Supplier</Text>
                <View style={styles.chipRow}>
                  {type === TransactionType.EXPENSE ? (
                    <TouchableOpacity
                      style={[styles.chip, !supplierId && styles.chipSelected]}
                      onPress={() => setSupplierId(null)}
                      disabled={saving}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          !supplierId && styles.chipTextSelected,
                        ]}
                      >
                        None
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  {suppliers.map((s) => {
                    const selected = supplierId === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setSupplierId(s.id)}
                        disabled={saving}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextSelected,
                          ]}
                        >
                          {s.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.row}>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Amount (₹)</Text>
                <TextInput
                  testID="edit-amount-input"
                  style={styles.input}
                  value={amountText}
                  onChangeText={(val) => {
                    setAmountText(val);
                    if (isPaymentType) setAmountPaidText(val);
                  }}
                  keyboardType="numeric"
                  editable={!saving}
                />
              </View>
              {!isPaymentType ? (
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Paid Now (₹)</Text>
                  <TextInput
                    testID="edit-paid-input"
                    style={styles.input}
                    value={amountPaidText}
                    onChangeText={setAmountPaidText}
                    keyboardType="numeric"
                    editable={!saving}
                  />
                </View>
              ) : null}
            </View>

            <View style={styles.paymentSummaryCard}>
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Paid</Text>
                <Text
                  style={[
                    styles.paymentSummaryValue,
                    { color: theme.colors.success },
                  ]}
                >
                  {formatINR(editPaid)}
                </Text>
              </View>
              <View style={styles.paymentDivider} />
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Pending</Text>
                <Text
                  style={[
                    styles.paymentSummaryValue,
                    {
                      color:
                        editPending > 0
                          ? theme.colors.warning
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {formatINR(editPending)}
                </Text>
              </View>
            </View>

            {!isPaymentType ? (
              <View style={styles.row}>
                <View style={[styles.fieldGroup, styles.flex2]}>
                  <Text style={styles.fieldLabel}>Item</Text>
                  <TextInput
                    style={styles.input}
                    value={itemName}
                    onChangeText={setItemName}
                    editable={!saving}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Qty</Text>
                  <TextInput
                    style={styles.input}
                    value={quantityText}
                    onChangeText={setQuantityText}
                    keyboardType="numeric"
                    editable={!saving}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Unit</Text>
                  <TextInput
                    style={styles.input}
                    value={unit}
                    onChangeText={setUnit}
                    editable={!saving}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.row}>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
                <TextInput
                  style={styles.input}
                  value={date}
                  onChangeText={setDate}
                  editable={!saving}
                />
              </View>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Notes</Text>
                <TextInput
                  style={styles.input}
                  value={notes}
                  onChangeText={setNotes}
                  editable={!saving}
                />
              </View>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                testID="cancel-edit-button"
                style={styles.cancelButton}
                onPress={() => {
                  populateForm(transaction);
                  setActionError(null);
                  setEditing(false);
                }}
                disabled={saving}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="save-edit-button"
                style={[styles.saveButton, saving && styles.buttonDisabled]}
                onPress={() => void handleSave()}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={showDeleteConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteConfirm(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="delete-confirm-modal">
            <Text style={styles.modalTitle}>Delete Transaction?</Text>
            <Text style={styles.modalBody}>
              This will remove the transaction and update related customer/supplier
              balances and reports.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                testID="cancel-delete-button"
                style={styles.cancelButton}
                onPress={() => setShowDeleteConfirm(false)}
                disabled={deleting}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="confirm-delete-button"
                style={[
                  styles.confirmDeleteButton,
                  deleting && styles.buttonDisabled,
                ]}
                onPress={() => void handleDelete()}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <Text style={styles.confirmDeleteText}>Delete</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const DetailRow: React.FC<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={styles.detailValue}>{value}</Text>
  </View>
);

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
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.md,
  },
  viewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  typeBadge: {
    borderRadius: theme.radii.sm,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 4,
  },
  typeBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dateText: {
    ...theme.typography.caption,
  },
  amountHero: {
    fontSize: 28,
    fontWeight: '700',
    color: theme.colors.text,
  },
  paymentSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
  },
  paymentSummaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  paymentDivider: {
    width: 1,
    height: 28,
    backgroundColor: theme.colors.border,
  },
  paymentSummaryLabel: {
    ...theme.typography.caption,
    fontSize: 12,
  },
  paymentSummaryValue: {
    fontSize: 17,
    fontWeight: '700',
    marginTop: 2,
  },
  detailRow: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.sm,
    gap: 2,
  },
  detailLabel: {
    ...theme.typography.label,
  },
  detailValue: {
    ...theme.typography.body,
  },
  actionRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  editButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primaryLight,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
  },
  editButtonText: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 15,
  },
  deleteButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
  },
  deleteButtonText: {
    color: theme.colors.danger,
    fontWeight: '600',
    fontSize: 15,
  },
  sectionTitle: {
    ...theme.typography.heading,
  },
  fieldGroup: {
    gap: theme.spacing.xs,
  },
  fieldLabel: {
    ...theme.typography.label,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  chip: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    backgroundColor: theme.colors.background,
  },
  chipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  chipTextSelected: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  flex1: {
    flex: 1,
  },
  flex2: {
    flex: 2,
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
    flex: 2,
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  errorText: {
    flex: 1,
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
  modalBody: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  confirmDeleteButton: {
    flex: 1,
    backgroundColor: theme.colors.danger,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  confirmDeleteText: {
    color: theme.colors.white,
    fontWeight: '700',
    fontSize: 15,
  },
});
