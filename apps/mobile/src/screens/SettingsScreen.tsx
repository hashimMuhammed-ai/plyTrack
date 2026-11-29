import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Category } from '@plywood/shared-types';
import { EmptyState, ErrorState } from '../components/StateViews';
import { useAuth } from '../context/AuthContext';
import {
  createCategory,
  fetchCategoriesList,
  updateCategory,
} from '../services/categoriesApi';
import { theme } from '../theme';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';

export const SettingsScreen: React.FC = () => {
  const { user, logout } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const savingEditRef = useRef(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const togglingRef = useRef(false);

  const loadCategories = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await fetchCategoriesList(true);
      setCategories(list);
    } catch (err) {
      setError({
        message: getErrorMessage(err, 'Unable to load categories.'),
        isNetwork: isNetworkError(err),
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCategories();
    }, [loadCategories])
  );

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      if (a.isActive !== b.isActive) {
        return a.isActive ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [categories]);

  const activeCount = useMemo(
    () => categories.filter((c) => c.isActive).length,
    [categories]
  );

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCreateError('Enter a category name.');
      return;
    }
    if (creatingRef.current || creating) return;

    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createCategory(trimmed);
      setCategories((prev) => [...prev, created]);
      setNewCategoryName('');
    } catch (err) {
      setCreateError(getErrorMessage(err, 'Unable to add category.'));
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const openRenameModal = (category: Category) => {
    setEditingCategory(category);
    setEditName(category.name);
    setEditError(null);
  };

  const handleSaveRename = async () => {
    if (!editingCategory || savingEditRef.current || savingEdit) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditError('Category name cannot be empty.');
      return;
    }

    savingEditRef.current = true;
    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await updateCategory(editingCategory.id, {
        name: trimmed,
      });
      setCategories((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      setEditingCategory(null);
    } catch (err) {
      setEditError(getErrorMessage(err, 'Unable to rename category.'));
    } finally {
      savingEditRef.current = false;
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (category: Category) => {
    if (togglingRef.current || togglingId === category.id) return;
    togglingRef.current = true;
    setTogglingId(category.id);
    try {
      const updated = await updateCategory(category.id, {
        isActive: !category.isActive,
      });
      setCategories((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
    } catch (err) {
      Alert.alert(
        'Update Failed',
        getErrorMessage(err, 'Unable to update category.')
      );
    } finally {
      togglingRef.current = false;
      setTogglingId(null);
    }
  };

  const handleLogoutPress = () => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => void logout(),
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadCategories(true)}
          tintColor={theme.colors.primary}
        />
      }
    >
      {/* Account Card */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.accountRow}>
          <View style={styles.avatarCircle}>
            <Ionicons
              name="person-outline"
              size={20}
              color={theme.colors.primary}
            />
          </View>
          <View style={styles.accountInfo}>
            <Text style={styles.accountTitle}>Owner</Text>
            <Text style={styles.accountEmail}>{user?.email ?? 'Signed in'}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogoutPress}
          activeOpacity={0.8}
        >
          <Ionicons
            name="log-out-outline"
            size={18}
            color={theme.colors.danger}
          />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
      </View>

      {/* Expense Categories Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionLabel}>Expense Categories</Text>
          <Text style={styles.countCaption}>
            {activeCount} active · {categories.length} total
          </Text>
        </View>
        <Text style={styles.helperText}>
          Active categories are used immediately by the AI entry parser.
        </Text>

        {/* Add Category Input */}
        <View style={styles.addRow}>
          <TextInput
            style={styles.addInput}
            placeholder="New category name (e.g. Packaging)"
            placeholderTextColor={theme.colors.textMuted}
            value={newCategoryName}
            onChangeText={(text) => {
              setNewCategoryName(text);
              if (createError) setCreateError(null);
            }}
            onSubmitEditing={() => void handleAddCategory()}
            returnKeyType="done"
            editable={!creating}
          />
          <TouchableOpacity
            style={[styles.addButton, creating && styles.buttonDisabled]}
            onPress={() => void handleAddCategory()}
            disabled={creating}
            activeOpacity={0.8}
          >
            {creating ? (
              <ActivityIndicator size="small" color={theme.colors.white} />
            ) : (
              <Text style={styles.addButtonText}>Add</Text>
            )}
          </TouchableOpacity>
        </View>

        {createError && <Text style={styles.inlineError}>{createError}</Text>}

        {error ? (
          <ErrorState
            testID="settings-error"
            retryTestID="retry-settings-button"
            message={error.message}
            isNetworkError={error.isNetwork}
            onRetry={() => void loadCategories()}
          />
        ) : loading && categories.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading categories...</Text>
          </View>
        ) : sortedCategories.length === 0 ? (
          <EmptyState
            testID="settings-empty"
            icon="pricetags-outline"
            title="No categories yet"
            description="Add an expense category above."
          />
        ) : (
          <View style={styles.listContainer}>
            {sortedCategories.map((category) => (
              <View key={category.id} style={styles.categoryRow}>
                <View style={styles.categoryInfo}>
                  <Text
                    style={[
                      styles.categoryName,
                      !category.isActive && styles.categoryNameInactive,
                    ]}
                  >
                    {category.name}
                  </Text>
                  {!category.isActive && (
                    <View style={styles.inactiveBadge}>
                      <Text style={styles.inactiveBadgeText}>Inactive</Text>
                    </View>
                  )}
                </View>

                <View style={styles.categoryActions}>
                  <TouchableOpacity
                    style={styles.iconButton}
                    onPress={() => openRenameModal(category)}
                    accessibilityLabel={`Rename ${category.name}`}
                  >
                    <Ionicons
                      name="create-outline"
                      size={18}
                      color={theme.colors.textSecondary}
                    />
                  </TouchableOpacity>
                  <Switch
                    value={category.isActive}
                    onValueChange={() => void handleToggleActive(category)}
                    disabled={togglingId === category.id}
                    trackColor={{
                      false: theme.colors.border,
                      true: theme.colors.primaryLight,
                    }}
                    thumbColor={
                      category.isActive
                        ? theme.colors.primary
                        : theme.colors.textMuted
                    }
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Rename Category Modal */}
      <Modal
        visible={editingCategory !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingCategory(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename Category</Text>
            <TextInput
              style={styles.modalInput}
              value={editName}
              onChangeText={(text) => {
                setEditName(text);
                if (editError) setEditError(null);
              }}
              placeholder="Category name"
              placeholderTextColor={theme.colors.textMuted}
              autoFocus
              editable={!savingEdit}
            />
            {editError && <Text style={styles.inlineError}>{editError}</Text>}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setEditingCategory(null)}
                disabled={savingEdit}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalSaveButton,
                  savingEdit && styles.buttonDisabled,
                ]}
                onPress={() => void handleSaveRename()}
                disabled={savingEdit}
              >
                {savingEdit ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
                ) : (
                  <Text style={styles.modalSaveText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  countCaption: {
    ...theme.typography.caption,
  },
  helperText: {
    ...theme.typography.caption,
    marginTop: -theme.spacing.xs,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: theme.radii.full,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountInfo: {
    flex: 1,
    gap: 2,
  },
  accountTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  accountEmail: {
    ...theme.typography.caption,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
  },
  logoutText: {
    color: theme.colors.danger,
    fontWeight: '600',
    fontSize: 15,
  },
  addRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  addInput: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    fontSize: 14,
    color: theme.colors.text,
  },
  addButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 64,
  },
  addButtonText: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  inlineError: {
    color: theme.colors.danger,
    fontSize: 13,
    marginTop: -theme.spacing.xs,
  },
  errorBox: {
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.radii.sm,
  },
  retryText: {
    color: theme.colors.danger,
    fontWeight: '600',
    fontSize: 13,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.lg,
  },
  loadingText: {
    ...theme.typography.caption,
  },
  emptyText: {
    ...theme.typography.caption,
    textAlign: 'center',
    paddingVertical: theme.spacing.md,
  },
  listContainer: {
    marginTop: theme.spacing.xs,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  categoryInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  categoryName: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.text,
  },
  categoryNameInactive: {
    color: theme.colors.textMuted,
    textDecorationLine: 'line-through',
  },
  inactiveBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.radii.sm,
  },
  inactiveBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  categoryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  iconButton: {
    padding: theme.spacing.xs + 2,
    borderRadius: theme.radii.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  modalTitle: {
    ...theme.typography.subheading,
  },
  modalInput: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    fontSize: 15,
    color: theme.colors.text,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
  },
  modalCancelButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.radii.md,
  },
  modalCancelText: {
    color: theme.colors.textSecondary,
    fontWeight: '600',
    fontSize: 14,
  },
  modalSaveButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.radii.md,
    minWidth: 72,
    alignItems: 'center',
  },
  modalSaveText: {
    color: theme.colors.white,
    fontWeight: '600',
    fontSize: 14,
  },
});
