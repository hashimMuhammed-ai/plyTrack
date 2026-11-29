import { Transaction } from '@plywood/shared-types';

export type AuthStackParamList = {
  Login: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Transactions: undefined;
  Parties: undefined;
  Reports: undefined;
  Settings: undefined;
};

export type AppStackParamList = {
  MainTabs: undefined;
  TransactionDetail: {
    transactionId: string;
    initialTransaction?: Transaction;
  };
  CustomerDetail: {
    customerId: string;
    initialName?: string;
  };
  SupplierDetail: {
    supplierId: string;
    initialName?: string;
  };
};
