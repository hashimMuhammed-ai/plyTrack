import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

export interface EmptyStateProps {
  icon?: IoniconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'document-text-outline',
  title,
  description,
  actionLabel,
  onAction,
  testID,
}) => (
  <View style={styles.emptyCard} testID={testID}>
    <Ionicons name={icon} size={32} color={theme.colors.textMuted} />
    <Text style={styles.emptyTitle}>{title}</Text>
    {description ? <Text style={styles.emptyDescription}>{description}</Text> : null}
    {actionLabel && onAction ? (
      <TouchableOpacity style={styles.actionButton} onPress={onAction}>
        <Text style={styles.actionButtonText}>{actionLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export interface ErrorStateProps {
  message: string;
  title?: string;
  isNetworkError?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
  testID?: string;
  retryTestID?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  message,
  title,
  isNetworkError = false,
  onRetry,
  retryLabel = 'Retry',
  testID,
  retryTestID,
}) => (
  <View style={styles.errorCard} testID={testID}>
    <Ionicons
      name={isNetworkError ? 'cloud-offline-outline' : 'alert-circle-outline'}
      size={32}
      color={theme.colors.danger}
    />
    <Text style={styles.errorTitle}>
      {title ?? (isNetworkError ? 'Connection Error' : 'Something went wrong')}
    </Text>
    <Text style={styles.errorMessage}>{message}</Text>
    {onRetry ? (
      <TouchableOpacity
        style={styles.retryButton}
        onPress={onRetry}
        testID={retryTestID}
      >
        <Ionicons name="refresh-outline" size={16} color={theme.colors.white} />
        <Text style={styles.retryButtonText}>{retryLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export interface ErrorBannerProps {
  message: string;
  isNetworkError?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
  testID?: string;
  retryTestID?: string;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  message,
  isNetworkError = false,
  onRetry,
  retryLabel = 'Retry',
  testID,
  retryTestID,
}) => (
  <View style={styles.banner} testID={testID}>
    <Ionicons
      name={isNetworkError ? 'cloud-offline-outline' : 'alert-circle-outline'}
      size={18}
      color={theme.colors.danger}
    />
    <Text style={styles.bannerText}>{message}</Text>
    {onRetry ? (
      <TouchableOpacity
        style={styles.bannerRetryBtn}
        onPress={onRetry}
        testID={retryTestID}
      >
        <Text style={styles.bannerRetryText}>{retryLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },
  emptyDescription: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  actionButton: {
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  errorCard: {
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: theme.spacing.xl,
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.danger,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },
  errorMessage: {
    fontSize: 13,
    color: theme.colors.danger,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    marginTop: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    backgroundColor: theme.colors.danger,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radii.md,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.white,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.dangerBg,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.danger,
    lineHeight: 18,
  },
  bannerRetryBtn: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.radii.sm,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.danger,
  },
  bannerRetryText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.danger,
  },
});
