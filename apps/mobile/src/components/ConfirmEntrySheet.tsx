import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Category,
  ParsedEntry,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';
import { ApiError } from '../services/apiClient';
import { confirmEntry } from '../services/entriesApi';
import { enqueueEntry, QueuedConfirmEntry } from '../services/offlineQueue';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { isNetworkError } from '../utils/errorMessages';
import {
  computePaymentSummary,
  getInitialPartyState,
  PartyState,
  validateAndBuildConfirmPayload,
} from './confirmEntryHelpers';

export interface ConfirmEntrySheetProps {
  draft: ParsedEntry | null;
  categories: Category[];
  onCancel: () => void;
  onConfirmed: (transaction: Transaction) => void;
  onQueuedOffline?: (entry: QueuedConfirmEntry) => void;
}

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: TransactionType.EXPENSE, label: 'Expense' },
  { value: TransactionType.SALE, label: 'Sale' },
  { value: TransactionType.PAYMENT_RECEIVED, label: 'Received' },
  { value: TransactionType.PAYMENT_MADE, label: 'Paid' },
];

export const ConfirmEntrySheet: React.FC<ConfirmEntrySheetProps> = ({
  draft,
  categories,
  onCancel,
  onConfirmed,
  onQueuedOffline,
}) => {
  const [type, setType] = useState<TransactionType>(TransactionType.EXPENSE);
  const [amountText, setAmountText] = useState('');
  const [amountPaidText, setAmountPaidText] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [customer, setCustomer] = useState<PartyState>({ mode: 'none', name: '' });
  const [supplier, setSupplier] = useState<PartyState>({ mode: 'none', name: '' });
  const [itemName, setItemName] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setType(draft.type);
    setAmountText(draft.amount > 0 ? String(draft.amount) : '');
    setAmountPaidText(String(draft.amountPaid));
    setCategoryId(draft.categoryId ?? categories[0]?.id);
    setCustomer(
      getInitialPartyState(
        draft.customerName,
        draft.customerMatches,
        draft.needsClarification
      )
    );
    setSupplier(
      getInitialPartyState(
        draft.supplierName,
        draft.supplierMatches,
        draft.needsClarification
      )
    );
    setItemName(draft.itemName ?? '');
    setQuantityText(draft.quantity !== undefined ? String(draft.quantity) : '');
    setUnit(draft.unit ?? '');
    setDate(draft.date.split('T')[0] ?? draft.date);
    setNotes('');
    setError(null);
    setSubmitting(false);
  }, [draft, categories]);

  const isPaymentType =
    type === TransactionType.PAYMENT_RECEIVED ||
    type === TransactionType.PAYMENT_MADE;
  const usesCustomer =
    type === TransactionType.SALE || type === TransactionType.PAYMENT_RECEIVED;
  const usesSupplier =
    type === TransactionType.EXPENSE || type === TransactionType.PAYMENT_MADE;

  const { amountPaid: parsedAmountPaid, pending: pendingAmount } = useMemo(
    () => computePaymentSummary(type, amountText, amountPaidText),
    [type, amountText, amountPaidText]
  );

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    setError(null);
    if (
      nextType === TransactionType.EXPENSE &&
      !categoryId &&
      categories.length > 0
    ) {
      setCategoryId(categories[0].id);
    }
    if (
      nextType === TransactionType.PAYMENT_RECEIVED ||
      nextType === TransactionType.PAYMENT_MADE
    ) {
      setAmountPaidText(amountText);
    }
  };

  const handleAmountChange = (value: string) => {
    setAmountText(value);
    if (isPaymentType) {
      setAmountPaidText(value);
    }
    if (error) setError(null);
  };

  const handleConfirm = async () => {
    if (!draft || submittingRef.current || submitting) return;
    const { payload, error: validationError } = validateAndBuildConfirmPayload(
      draft,
      {
        type,
        amountText,
        amountPaidText,
        categoryId,
        customer,
        supplier,
        itemName,
        quantityText,
        unit,
        date,
        notes,
      }
    );
    if (validationError || !payload) {
      setError(validationError ?? 'Invalid entry.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await confirmEntry(payload);
      onConfirmed(saved);
    } catch (err) {
      if (isNetworkError(err) && onQueuedOffline) {
        try {
          const queued = await enqueueEntry(payload);
          onQueuedOffline(queued);
          return;
        } catch {
          // Fall through to normal error message if local queue write fails
        }
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not save transaction. Please try again.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!draft) return null;

  const activePartyState = usesCustomer ? customer : supplier;
  const setActivePartyState = usesCustomer ? setCustomer : setSupplier;
  const activeMatches = usesCustomer
    ? draft.customerMatches ?? []
    : draft.supplierMatches ?? [];
  const partyLabel = usesCustomer ? 'Customer' : 'Supplier';

  return (
    <Modal
      visible={draft !== null}
      animationType="slide"
      transparent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet} testID="confirm-entry-sheet">
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Confirm Entry</Text>
              <Text style={styles.rawText} numberOfLines={1}>
                &ldquo;{draft.rawText}&rdquo;
              </Text>
            </View>
            <TouchableOpacity
              testID="confirm-sheet-close"
              onPress={onCancel}
              disabled={submitting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Clarification Questions */}
            {draft.needsClarification && draft.clarificationQuestions.length > 0 ? (
              <View style={styles.clarificationBox} testID="clarification-box">
                <View style={styles.clarificationHeader}>
                  <Ionicons
                    name="help-circle-outline"
                    size={18}
                    color={theme.colors.warning}
                  />
                  <Text style={styles.clarificationTitle}>Needs Clarification</Text>
                </View>
                {draft.clarificationQuestions.map((q, idx) => (
                  <Text key={idx} style={styles.clarificationText}>
                    • {q}
                  </Text>
                ))}
              </View>
            ) : null}

            {/* Transaction Type */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.chipRow}>
                {TYPE_OPTIONS.map((opt) => {
                  const selected = type === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      testID={`type-chip-${opt.value}`}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => handleTypeChange(opt.value)}
                      disabled={submitting}
                    >
                      <Text
                        style={[styles.chipText, selected && styles.chipTextSelected]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Category (Expenses only) */}
            {type === TransactionType.EXPENSE ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Category</Text>
                <View style={styles.chipRow}>
                  {categories.map((cat) => {
                    const selected = categoryId === cat.id;
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        testID={`category-chip-${cat.id}`}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => {
                          setCategoryId(cat.id);
                          if (error) setError(null);
                        }}
                        disabled={submitting}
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

            {/* Party & Tappable Match Answers */}
            {usesCustomer || usesSupplier ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{partyLabel}</Text>

                {activeMatches.length > 0 ? (
                  <View style={styles.matchSection} testID="party-matches">
                    <Text style={styles.helperText}>
                      Tap a match or create a new {partyLabel.toLowerCase()}:
                    </Text>
                    <View style={styles.chipRow}>
                      {activeMatches.map((match) => {
                        const selected =
                          activePartyState.mode === 'existing' &&
                          activePartyState.id === match.id;
                        return (
                          <TouchableOpacity
                            key={match.id}
                            testID={`party-match-${match.id}`}
                            style={[
                              styles.matchChip,
                              selected && styles.matchChipSelected,
                            ]}
                            onPress={() => {
                              setActivePartyState({
                                mode: 'existing',
                                id: match.id,
                                name: match.name,
                              });
                              if (error) setError(null);
                            }}
                            disabled={submitting}
                          >
                            <Ionicons
                              name={selected ? 'checkmark-circle' : 'person-outline'}
                              size={15}
                              color={
                                selected
                                  ? theme.colors.white
                                  : theme.colors.primary
                              }
                            />
                            <Text
                              style={[
                                styles.matchChipText,
                                selected && styles.matchChipTextSelected,
                              ]}
                            >
                              {match.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}

                      {activePartyState.name.trim() ? (
                        <TouchableOpacity
                          testID="party-create-new-chip"
                          style={[
                            styles.matchChip,
                            activePartyState.mode === 'new' &&
                              styles.matchChipSelected,
                          ]}
                          onPress={() => {
                            setActivePartyState((prev) => ({
                              mode: 'new',
                              name: prev.name,
                            }));
                            if (error) setError(null);
                          }}
                          disabled={submitting}
                        >
                          <Ionicons
                            name="add-circle-outline"
                            size={15}
                            color={
                              activePartyState.mode === 'new'
                                ? theme.colors.white
                                : theme.colors.primary
                            }
                          />
                          <Text
                            style={[
                              styles.matchChipText,
                              activePartyState.mode === 'new' &&
                                styles.matchChipTextSelected,
                            ]}
                          >
                            New &ldquo;{activePartyState.name.trim()}&rdquo;
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                <TextInput
                  testID="party-name-input"
                  style={styles.input}
                  value={activePartyState.name}
                  onChangeText={(val) => {
                    setActivePartyState({
                      mode: val.trim() ? 'new' : 'none',
                      name: val,
                    });
                    if (error) setError(null);
                  }}
                  placeholder={`Optional ${partyLabel.toLowerCase()} name`}
                  placeholderTextColor={theme.colors.textMuted}
                  editable={!submitting}
                />
              </View>
            ) : null}

            {/* Amount & Paid / Pending */}
            <View style={styles.row}>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Amount (₹)</Text>
                <TextInput
                  testID="confirm-amount-input"
                  style={styles.input}
                  value={amountText}
                  onChangeText={handleAmountChange}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={theme.colors.textMuted}
                  editable={!submitting}
                />
              </View>

              {!isPaymentType ? (
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Paid Now (₹)</Text>
                  <TextInput
                    testID="confirm-paid-input"
                    style={styles.input}
                    value={amountPaidText}
                    onChangeText={(val) => {
                      setAmountPaidText(val);
                      if (error) setError(null);
                    }}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={theme.colors.textMuted}
                    editable={!submitting}
                  />
                </View>
              ) : null}
            </View>

            {/* Quick Paid / Credit Toggles */}
            {!isPaymentType ? (
              <View style={styles.chipRow}>
                <TouchableOpacity
                  testID="quick-full-paid"
                  style={styles.quickButton}
                  onPress={() => {
                    setAmountPaidText(amountText || '0');
                    if (error) setError(null);
                  }}
                  disabled={submitting}
                >
                  <Text style={styles.quickButtonText}>Full Paid</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="quick-credit"
                  style={styles.quickButton}
                  onPress={() => {
                    setAmountPaidText('0');
                    if (error) setError(null);
                  }}
                  disabled={submitting}
                >
                  <Text style={styles.quickButtonText}>All Pending (Credit)</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Paid vs Pending Summary Box */}
            <View style={styles.paymentSummaryCard} testID="payment-summary-card">
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Paid</Text>
                <Text
                  testID="summary-paid-value"
                  style={[styles.paymentSummaryValue, { color: theme.colors.success }]}
                >
                  {formatINR(parsedAmountPaid)}
                </Text>
              </View>
              <View style={styles.paymentDivider} />
              <View style={styles.paymentSummaryItem}>
                <Text style={styles.paymentSummaryLabel}>Pending</Text>
                <Text
                  testID="summary-pending-value"
                  style={[
                    styles.paymentSummaryValue,
                    {
                      color:
                        pendingAmount > 0
                          ? theme.colors.warning
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {formatINR(pendingAmount)}
                </Text>
              </View>
            </View>

            {/* Item / Quantity / Unit */}
            {!isPaymentType ? (
              <View style={styles.row}>
                <View style={[styles.fieldGroup, styles.flex2]}>
                  <Text style={styles.fieldLabel}>Item</Text>
                  <TextInput
                    testID="confirm-item-input"
                    style={styles.input}
                    value={itemName}
                    onChangeText={setItemName}
                    placeholder="e.g. Plywood sheets"
                    placeholderTextColor={theme.colors.textMuted}
                    editable={!submitting}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Qty</Text>
                  <TextInput
                    testID="confirm-qty-input"
                    style={styles.input}
                    value={quantityText}
                    onChangeText={setQuantityText}
                    keyboardType="numeric"
                    placeholder="20"
                    placeholderTextColor={theme.colors.textMuted}
                    editable={!submitting}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>Unit</Text>
                  <TextInput
                    testID="confirm-unit-input"
                    style={styles.input}
                    value={unit}
                    onChangeText={setUnit}
                    placeholder="sheets"
                    placeholderTextColor={theme.colors.textMuted}
                    editable={!submitting}
                  />
                </View>
              </View>
            ) : null}

            {/* Date & Notes */}
            <View style={styles.row}>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
                <TextInput
                  testID="confirm-date-input"
                  style={styles.input}
                  value={date}
                  onChangeText={setDate}
                  placeholder="2026-11-28"
                  placeholderTextColor={theme.colors.textMuted}
                  editable={!submitting}
                />
              </View>
              <View style={[styles.fieldGroup, styles.flex1]}>
                <Text style={styles.fieldLabel}>Notes</Text>
                <TextInput
                  testID="confirm-notes-input"
                  style={styles.input}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Optional note"
                  placeholderTextColor={theme.colors.textMuted}
                  editable={!submitting}
                />
              </View>
            </View>

            {error ? (
              <View style={styles.errorBanner} testID="confirm-error-banner">
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={theme.colors.danger}
                />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              testID="cancel-entry-button"
              style={styles.cancelButton}
              onPress={onCancel}
              disabled={submitting}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="confirm-entry-button"
              style={[
                styles.confirmButton,
                submitting && styles.confirmButtonDisabled,
              ]}
              onPress={() => void handleConfirm()}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={theme.colors.white} size="small" />
              ) : (
                <Text style={styles.confirmButtonText}>Confirm & Save</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 25, 23, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radii.lg + 4,
    borderTopRightRadius: theme.radii.lg + 4,
    maxHeight: '90%',
    paddingTop: theme.spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: theme.radii.full,
    backgroundColor: theme.colors.border,
    marginBottom: theme.spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: {
    ...theme.typography.heading,
  },
  rawText: {
    ...theme.typography.caption,
    marginTop: 2,
    maxWidth: 280,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  clarificationBox: {
    backgroundColor: theme.colors.warningBg,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  clarificationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  clarificationTitle: {
    color: theme.colors.warning,
    fontWeight: '700',
    fontSize: 13,
  },
  clarificationText: {
    color: theme.colors.warning,
    fontSize: 13,
  },
  fieldGroup: {
    gap: theme.spacing.xs,
  },
  fieldLabel: {
    ...theme.typography.label,
  },
  helperText: {
    ...theme.typography.caption,
    fontSize: 12,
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
  matchSection: {
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.xs,
  },
  matchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.radii.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    backgroundColor: theme.colors.primaryLight,
  },
  matchChipSelected: {
    backgroundColor: theme.colors.primary,
  },
  matchChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  matchChipTextSelected: {
    color: theme.colors.white,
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
  quickButton: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radii.sm,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 1,
  },
  quickButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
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
  footer: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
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
  confirmButton: {
    flex: 2,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  confirmButtonDisabled: {
    opacity: 0.6,
  },
  confirmButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.white,
  },
});
