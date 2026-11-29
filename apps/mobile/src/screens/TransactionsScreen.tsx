import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
  CustomerWithBalance,
  SupplierWithBalance,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';
import { EmptyState, ErrorBanner, ErrorState } from '../components/StateViews';
import { AppStackParamList } from '../navigation/types';
import { fetchCategories, getTodayISTDate } from '../services/entriesApi';
import {
  fetchCustomers,
  fetchSuppliers,
  fetchTransactions,
} from '../services/transactionsApi';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';
import {
  formatShortDate,
  TRANSACTION_TYPE_META,
} from '../utils/transactionMeta';

const PAGE_LIMIT = 20;

const TYPE_FILTERS: { value: TransactionType | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: TransactionType.EXPENSE, label: 'Expense' },
  { value: TransactionType.SALE, label: 'Sale' },
  { value: TransactionType.PAYMENT_RECEIVED, label: 'Received' },
  { value: TransactionType.PAYMENT_MADE, label: 'Paid' },
];

type NavProp = NativeStackNavigationProp<AppStackParamList>;

export const TransactionsScreen: React.FC = () => {
  const navigation = useNavigation<NavProp>();

  const [selectedType, setSelectedType] = useState<TransactionType | undefined>(
    undefined
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>(
    undefined
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierWithBalance[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );
  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );
  const supplierMap = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers]
  );

  const loadLookups = useCallback(async () => {
    try {
      const [cats, custs, sups] = await Promise.all([
        fetchCategories(),
        fetchCustomers(),
        fetchSuppliers(),
      ]);
      setCategories(cats);
      setCustomers(custs);
      setSuppliers(sups);
    } catch {
      // Lookups are non-fatal; list still renders without resolved names.
    }
  }, []);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'initial' | 'refresh' | 'more') => {
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      if (mode !== 'more') setError(null);

      try {
        const res = await fetchTransactions({
          type: selectedType,
          categoryId:
            !selectedType || selectedType === TransactionType.EXPENSE
              ? selectedCategoryId
              : undefined,
          from: fromDate.trim() || undefined,
          to: toDate.trim() || undefined,
          page: targetPage,
          limit: PAGE_LIMIT,
        });
        setTransactions((prev) =>
          targetPage === 1 ? res.data : [...prev, ...res.data]
        );
        setPage(res.page);
        setTotalPages(res.totalPages);
        setTotalCount(res.total);
      } catch (err) {
        setError({
          message: getErrorMessage(err, 'Unable to load transactions.'),
          isNetwork: isNetworkError(err),
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [selectedType, selectedCategoryId, fromDate, toDate]
  );

  useFocusEffect(
    useCallback(() => {
      void loadLookups();
      void loadPage(1, 'initial');
    }, [loadLookups, loadPage])
  );

  const handleLoadMore = () => {
    if (loading || loadingMore || page >= totalPages) return;
    void loadPage(page + 1, 'more');
  };

  const applyDatePreset = (preset: 'all' | 'today' | 'month') => {
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const today = getTodayISTDate();
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
      return;
    }
    const monthStart = `${today.slice(0, 7)}-01`;
    setFromDate(monthStart);
    setToDate(today);
  };

  const activeFilterCount =
    (selectedCategoryId ? 1 : 0) + (fromDate.trim() || toDate.trim() ? 1 : 0);

  const clearExtraFilters = () => {
    setSelectedCategoryId(undefined);
    setFromDate('');
    setToDate('');
  };

  const hasAnyFilter =
    selectedType !== undefined ||
    selectedCategoryId !== undefined ||
    fromDate.trim().length > 0 ||
    toDate.trim().length > 0;

  const clearAllFilters = () => {
    setSelectedType(undefined);
    clearExtraFilters();
  };

  const renderTransaction = ({ item }: { item: Transaction }) => {
    const meta = TRANSACTION_TYPE_META[item.type];
    const pending = Math.max(0, item.amount - item.amountPaid);
    const partyName = item.customerId
      ? customerMap.get(item.customerId)
      : item.supplierId
      ? supplierMap.get(item.supplierId)
      : undefined;
    const categoryName = item.categoryId
      ? categoryMap.get(item.categoryId)
      : undefined;
    const subtitleParts = [
      categoryName,
      partyName,
      formatShortDate(item.date),
    ].filter(Boolean);

    return (
      <TouchableOpacity
        testID={`tx-item-${item.id}`}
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
          <Text style={styles.txSubtitle} numberOfLines={1}>
            {subtitleParts.join(' • ')}
          </Text>
        </View>
        <View style={styles.txRight}>
          <Text style={styles.txAmount}>{formatINR(item.amount)}</Text>
          {pending > 0 ? (
            <Text style={styles.txPending}>Pending {formatINR(pending)}</Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Type Filter Chips + Filter Toggle */}
      <View style={styles.filterHeader}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeChipRow}
        >
          {TYPE_FILTERS.map((f) => {
            const selected = selectedType === f.value;
            return (
              <TouchableOpacity
                key={f.label}
                testID={`filter-type-${f.value ?? 'ALL'}`}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => {
                  setSelectedType(f.value);
                  if (f.value && f.value !== TransactionType.EXPENSE) {
                    setSelectedCategoryId(undefined);
                  }
                }}
              >
                <Text
                  style={[styles.chipText, selected && styles.chipTextSelected]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TouchableOpacity
          testID="toggle-filters-button"
          style={[
            styles.filterToggleBtn,
            activeFilterCount > 0 && styles.filterToggleBtnActive,
          ]}
          onPress={() => setShowFilters((v) => !v)}
        >
          <Ionicons
            name="options-outline"
            size={18}
            color={
              activeFilterCount > 0 ? theme.colors.white : theme.colors.text
            }
          />
          {activeFilterCount > 0 ? (
            <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
          ) : null}
        </TouchableOpacity>
      </View>

      {/* Collapsible Category & Date Range Filters */}
      {showFilters ? (
        <View style={styles.filterPanel} testID="filter-panel">
          {!selectedType || selectedType === TransactionType.EXPENSE ? (
            <View style={styles.filterSection}>
              <Text style={styles.filterLabel}>Category</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.typeChipRow}
              >
                <TouchableOpacity
                  style={[
                    styles.chip,
                    !selectedCategoryId && styles.chipSelected,
                  ]}
                  onPress={() => setSelectedCategoryId(undefined)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      !selectedCategoryId && styles.chipTextSelected,
                    ]}
                  >
                    All Categories
                  </Text>
                </TouchableOpacity>
                {categories.map((cat) => {
                  const selected = selectedCategoryId === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setSelectedCategoryId(cat.id)}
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
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.filterSection}>
            <View style={styles.filterLabelRow}>
              <Text style={styles.filterLabel}>Date Range</Text>
              <View style={styles.presetRow}>
                <TouchableOpacity onPress={() => applyDatePreset('today')}>
                  <Text style={styles.presetLink}>Today</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => applyDatePreset('month')}>
                  <Text style={styles.presetLink}>This Month</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => applyDatePreset('all')}>
                  <Text style={styles.presetLink}>All</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.dateRow}>
              <TextInput
                testID="filter-from-input"
                style={[styles.dateInput, styles.flex1]}
                value={fromDate}
                onChangeText={setFromDate}
                placeholder="From YYYY-MM-DD"
                placeholderTextColor={theme.colors.textMuted}
              />
              <TextInput
                testID="filter-to-input"
                style={[styles.dateInput, styles.flex1]}
                value={toDate}
                onChangeText={setToDate}
                placeholder="To YYYY-MM-DD"
                placeholderTextColor={theme.colors.textMuted}
              />
            </View>
          </View>

          {activeFilterCount > 0 ? (
            <TouchableOpacity onPress={clearExtraFilters}>
              <Text style={styles.clearFiltersText}>Clear filters</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* Count & Error */}
      <View style={styles.metaBar}>
        <Text style={styles.countText}>
          {totalCount} {totalCount === 1 ? 'transaction' : 'transactions'}
        </Text>
      </View>

      {loading && transactions.length === 0 ? (
        <ActivityIndicator
          style={styles.centerLoader}
          size="large"
          color={theme.colors.primary}
        />
      ) : error && transactions.length === 0 ? (
        <View style={styles.stateContainer}>
          <ErrorState
            testID="transactions-error"
            retryTestID="retry-transactions-button"
            message={error.message}
            isNetworkError={error.isNetwork}
            onRetry={() => void loadPage(1, 'initial')}
          />
        </View>
      ) : (
        <>
          {error ? (
            <View style={styles.bannerContainer}>
              <ErrorBanner
                testID="transactions-error-banner"
                retryTestID="retry-transactions-banner-button"
                message={error.message}
                isNetworkError={error.isNetwork}
                onRetry={() => void loadPage(1, 'refresh')}
              />
            </View>
          ) : null}
          <FlatList
            data={transactions}
            keyExtractor={(item) => item.id}
            renderItem={renderTransaction}
            contentContainerStyle={styles.listContent}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadPage(1, 'refresh')}
                tintColor={theme.colors.primary}
              />
            }
            ListEmptyComponent={
              <EmptyState
                testID="transactions-empty"
                icon="receipt-outline"
                title={
                  hasAnyFilter
                    ? 'No matching transactions'
                    : 'No transactions yet'
                }
                description={
                  hasAnyFilter
                    ? 'Try adjusting or clearing your filters.'
                    : 'Add your first expense, sale, or payment from the Home tab.'
                }
                actionLabel={hasAnyFilter ? 'Clear filters' : undefined}
                onAction={hasAnyFilter ? clearAllFilters : undefined}
              />
            }
            ListFooterComponent={
              loadingMore ? (
                <ActivityIndicator
                  style={styles.footerLoader}
                  color={theme.colors.primary}
                />
              ) : page < totalPages ? (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={handleLoadMore}
                >
                  <Text style={styles.loadMoreText}>Load more</Text>
                </TouchableOpacity>
              ) : null
            }
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingVertical: theme.spacing.sm,
    paddingRight: theme.spacing.md,
  },
  typeChipRow: {
    paddingHorizontal: theme.spacing.md,
    gap: theme.spacing.xs,
    alignItems: 'center',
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
  filterToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    backgroundColor: theme.colors.background,
  },
  filterToggleBtnActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterBadgeText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  filterPanel: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  filterSection: {
    gap: theme.spacing.xs,
  },
  filterLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  filterLabel: {
    ...theme.typography.label,
  },
  presetRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  presetLink: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  dateRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  flex1: {
    flex: 1,
  },
  dateInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 4,
    fontSize: 13,
    color: theme.colors.text,
  },
  clearFiltersText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.danger,
  },
  metaBar: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
  },
  countText: {
    ...theme.typography.caption,
    fontSize: 12,
  },
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.md,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    flex: 1,
  },
  retryLink: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  centerLoader: {
    marginTop: theme.spacing.xxl,
  },
  stateContainer: {
    padding: theme.spacing.lg,
  },
  bannerContainer: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.sm,
  },
  listContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.xxl,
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
  txSubtitle: {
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
    marginTop: theme.spacing.md,
  },
  emptyText: {
    ...theme.typography.caption,
    textAlign: 'center',
  },
  footerLoader: {
    marginVertical: theme.spacing.md,
  },
  loadMoreButton: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  loadMoreText: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
});
