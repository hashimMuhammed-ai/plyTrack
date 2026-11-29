import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import {
  CustomerWithBalance,
  SupplierWithBalance,
} from '@plywood/shared-types';
import { EmptyState, ErrorBanner, ErrorState } from '../components/StateViews';
import { AppStackParamList } from '../navigation/types';
import { ApiError } from '../services/apiClient';
import {
  createCustomer,
  createSupplier,
  fetchCustomersList,
  fetchSuppliersList,
} from '../services/partiesApi';
import { theme } from '../theme';
import { formatINR } from '../utils/currency';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';

type PartyTab = 'customers' | 'suppliers';
type PartyRow = CustomerWithBalance | SupplierWithBalance;
type NavProp = NativeStackNavigationProp<AppStackParamList>;

export const PartiesScreen: React.FC = () => {
  const navigation = useNavigation<NavProp>();

  const [activeTab, setActiveTab] = useState<PartyTab>('customers');
  const [searchQuery, setSearchQuery] = useState('');
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierWithBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadParties = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [custs, sups] = await Promise.all([
          fetchCustomersList(searchQuery),
          fetchSuppliersList(searchQuery),
        ]);
        setCustomers(custs);
        setSuppliers(sups);
      } catch (err) {
        setError({
          message: getErrorMessage(err, 'Unable to load parties.'),
          isNetwork: isNetworkError(err),
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [searchQuery]
  );

  useFocusEffect(
    useCallback(() => {
      void loadParties();
    }, [loadParties])
  );

  const activeList: PartyRow[] =
    activeTab === 'customers' ? customers : suppliers;

  const totalPending = useMemo(
    () =>
      activeList.reduce(
        (sum, item) => sum + (item.balance > 0 ? item.balance : 0),
        0
      ),
    [activeList]
  );

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError('Name is required.');
      return;
    }
    if (creatingRef.current || creating) return;

    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const payload = {
        name: trimmed,
        phone: newPhone.trim() || null,
      };
      if (activeTab === 'customers') {
        await createCustomer(payload);
      } else {
        await createSupplier(payload);
      }
      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      void loadParties(true);
    } catch (err) {
      setCreateError(
        err instanceof ApiError ? err.message : 'Could not create party.'
      );
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const renderParty = ({ item }: { item: PartyRow }) => {
    const isCustomer = activeTab === 'customers';
    const balance = item.balance;
    const statusText =
      balance > 0
        ? isCustomer
          ? 'To Receive'
          : 'To Pay'
        : balance < 0
        ? 'Advance'
        : 'Settled';
    const balanceColor =
      balance > 0
        ? isCustomer
          ? theme.colors.success
          : theme.colors.danger
        : theme.colors.textSecondary;

    return (
      <TouchableOpacity
        testID={`party-row-${item.id}`}
        style={styles.partyCard}
        onPress={() => {
          if (isCustomer) {
            navigation.navigate('CustomerDetail', {
              customerId: item.id,
              initialName: item.name,
            });
          } else {
            navigation.navigate('SupplierDetail', {
              supplierId: item.id,
              initialName: item.name,
            });
          }
        }}
      >
        <View style={styles.partyLeft}>
          <Text style={styles.partyName}>{item.name}</Text>
          {item.phone ? (
            <Text style={styles.partyPhone}>{item.phone}</Text>
          ) : null}
        </View>
        <View style={styles.partyRight}>
          <Text style={[styles.partyBalance, { color: balanceColor }]}>
            {formatINR(Math.abs(balance))}
          </Text>
          <Text style={styles.partyStatus}>{statusText}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Segmented Tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          testID="tab-customers"
          style={[
            styles.tabButton,
            activeTab === 'customers' && styles.tabButtonActive,
          ]}
          onPress={() => setActiveTab('customers')}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === 'customers' && styles.tabTextActive,
            ]}
          >
            Customers ({customers.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="tab-suppliers"
          style={[
            styles.tabButton,
            activeTab === 'suppliers' && styles.tabButtonActive,
          ]}
          onPress={() => setActiveTab('suppliers')}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === 'suppliers' && styles.tabTextActive,
            ]}
          >
            Suppliers ({suppliers.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search + Add */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons
            name="search-outline"
            size={18}
            color={theme.colors.textMuted}
          />
          <TextInput
            testID="party-search-input"
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={
              activeTab === 'customers'
                ? 'Search customers...'
                : 'Search suppliers...'
            }
            placeholderTextColor={theme.colors.textMuted}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.colors.textMuted}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          testID="add-party-button"
          style={styles.addButton}
          onPress={() => {
            setNewName('');
            setNewPhone('');
            setCreateError(null);
            setShowAddModal(true);
          }}
        >
          <Ionicons name="add" size={20} color={theme.colors.white} />
        </TouchableOpacity>
      </View>

      {/* Total Pending Summary */}
      <View style={styles.totalCard}>
        <Text style={styles.totalLabel}>
          {activeTab === 'customers'
            ? 'Total Pending to Receive'
            : 'Total Amount Owed'}
        </Text>
        <Text
          style={[
            styles.totalValue,
            {
              color:
                activeTab === 'customers'
                  ? theme.colors.success
                  : theme.colors.danger,
            },
          ]}
        >
          {formatINR(totalPending)}
        </Text>
      </View>

      {loading && activeList.length === 0 ? (
        <ActivityIndicator
          style={styles.centerLoader}
          size="large"
          color={theme.colors.primary}
        />
      ) : error && activeList.length === 0 ? (
        <View style={styles.stateContainer}>
          <ErrorState
            testID="parties-error"
            retryTestID="retry-parties-button"
            message={error.message}
            isNetworkError={error.isNetwork}
            onRetry={() => void loadParties()}
          />
        </View>
      ) : (
        <>
          {error ? (
            <View style={styles.bannerContainer}>
              <ErrorBanner
                testID="parties-error-banner"
                retryTestID="retry-parties-banner-button"
                message={error.message}
                isNetworkError={error.isNetwork}
                onRetry={() => void loadParties(true)}
              />
            </View>
          ) : null}
          <FlatList
            data={activeList}
            keyExtractor={(item) => item.id}
            renderItem={renderParty}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadParties(true)}
                tintColor={theme.colors.primary}
              />
            }
            ListEmptyComponent={
              <EmptyState
                testID="parties-empty"
                icon="people-outline"
                title={
                  searchQuery.trim()
                    ? `No ${activeTab} match "${searchQuery.trim()}"`
                    : activeTab === 'customers'
                    ? 'No customers yet'
                    : 'No suppliers yet'
                }
                description={
                  searchQuery.trim()
                    ? 'Try a different name or clear the search.'
                    : 'Tap + to add one, or they will be created automatically when you confirm an entry.'
                }
                actionLabel={searchQuery.trim() ? 'Clear search' : undefined}
                onAction={
                  searchQuery.trim() ? () => setSearchQuery('') : undefined
                }
              />
            }
          />
        </>
      )}

      {/* Add Customer / Supplier Modal */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAddModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              New {activeTab === 'customers' ? 'Customer' : 'Supplier'}
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                style={styles.input}
                value={newName}
                onChangeText={setNewName}
                placeholder="e.g. Ravi K"
                editable={!creating}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Phone (optional)</Text>
              <TextInput
                style={styles.input}
                value={newPhone}
                onChangeText={setNewPhone}
                placeholder="Phone number"
                keyboardType="phone-pad"
                editable={!creating}
              />
            </View>

            {createError ? (
              <Text style={styles.errorText}>{createError}</Text>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowAddModal(false)}
                disabled={creating}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, creating && styles.buttonDisabled]}
                onPress={() => void handleCreate()}
                disabled={creating}
              >
                {creating ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Create</Text>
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
  stateContainer: {
    padding: theme.spacing.lg,
  },
  bannerContainer: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  tabButton: {
    flex: 1,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.radii.md,
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.primary,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  tabTextActive: {
    color: theme.colors.white,
  },
  searchRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: theme.spacing.sm + 2,
    fontSize: 15,
    color: theme.colors.text,
  },
  addButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    width: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  totalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  totalLabel: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '700',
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
  },
  retryLink: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  centerLoader: {
    marginTop: theme.spacing.xxl,
  },
  listContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.xxl,
  },
  partyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  partyLeft: {
    flex: 1,
    marginRight: theme.spacing.md,
    gap: 2,
  },
  partyName: {
    ...theme.typography.subheading,
  },
  partyPhone: {
    ...theme.typography.caption,
    fontSize: 12,
  },
  partyRight: {
    alignItems: 'flex-end',
  },
  partyBalance: {
    fontSize: 16,
    fontWeight: '700',
  },
  partyStatus: {
    ...theme.typography.caption,
    fontSize: 11,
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
