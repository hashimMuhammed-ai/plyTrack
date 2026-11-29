import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { LoginScreen } from '../screens/LoginScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { TransactionsScreen } from '../screens/TransactionsScreen';
import { TransactionDetailScreen } from '../screens/TransactionDetailScreen';
import { PartiesScreen } from '../screens/PartiesScreen';
import { CustomerDetailScreen } from '../screens/CustomerDetailScreen';
import { SupplierDetailScreen } from '../screens/SupplierDetailScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { theme } from '../theme';
import { AppStackParamList, AuthStackParamList, MainTabParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const MainTab = createBottomTabNavigator<MainTabParamList>();

const TAB_ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Home: 'home-outline',
  Transactions: 'list-outline',
  Parties: 'people-outline',
  Reports: 'bar-chart-outline',
  Settings: 'settings-outline',
};

const MainTabs: React.FC = () => (
  <MainTab.Navigator
    screenOptions={({ route }) => ({
      headerStyle: { backgroundColor: theme.colors.surface },
      headerTintColor: theme.colors.text,
      headerTitleStyle: { fontWeight: '600' },
      tabBarActiveTintColor: theme.colors.primary,
      tabBarInactiveTintColor: theme.colors.textMuted,
      tabBarStyle: {
        backgroundColor: theme.colors.surface,
        borderTopColor: theme.colors.border,
      },
      tabBarIcon: ({ color, size }) => (
        <Ionicons name={TAB_ICONS[route.name]} size={size} color={color} />
      ),
    })}
  >
    <MainTab.Screen name="Home" component={HomeScreen} options={{ title: 'PlyTrack' }} />
    <MainTab.Screen name="Transactions" component={TransactionsScreen} />
    <MainTab.Screen name="Parties" component={PartiesScreen} />
    <MainTab.Screen name="Reports" component={ReportsScreen} />
    <MainTab.Screen name="Settings" component={SettingsScreen} />
  </MainTab.Navigator>
);

export const RootNavigator: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {isAuthenticated ? (
        <AppStack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: theme.colors.surface },
            headerTintColor: theme.colors.text,
            headerTitleStyle: { fontWeight: '600' },
          }}
        >
          <AppStack.Screen
            name="MainTabs"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <AppStack.Screen
            name="TransactionDetail"
            component={TransactionDetailScreen}
            options={{ title: 'Transaction Detail' }}
          />
          <AppStack.Screen
            name="CustomerDetail"
            component={CustomerDetailScreen}
            options={({ route }) => ({
              title: route.params.initialName ?? 'Customer Ledger',
            })}
          />
          <AppStack.Screen
            name="SupplierDetail"
            component={SupplierDetailScreen}
            options={({ route }) => ({
              title: route.params.initialName ?? 'Supplier Ledger',
            })}
          />
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login" component={LoginScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
