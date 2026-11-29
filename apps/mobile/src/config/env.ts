import { Platform } from 'react-native';

function getDefaultBaseUrl(): string {
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:3000/api';
  }
  return 'http://localhost:3000/api';
}

const configuredUrl = process.env['EXPO_PUBLIC_API_URL']?.trim();

/**
 * Single source of truth for the backend API base URL.
 */
export const API_BASE_URL = (configuredUrl || getDefaultBaseUrl()).replace(/\/+$/, '');
