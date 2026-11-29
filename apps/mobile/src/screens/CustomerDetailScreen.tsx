import React, { useCallback } from 'react';
import { RouteProp, useRoute } from '@react-navigation/native';
import { PartyLedgerView } from '../components/PartyLedgerView';
import { AppStackParamList } from '../navigation/types';
import { fetchCustomerLedger, updateCustomer } from '../services/partiesApi';

type CustomerRouteProp = RouteProp<AppStackParamList, 'CustomerDetail'>;

export const CustomerDetailScreen: React.FC = () => {
  const route = useRoute<CustomerRouteProp>();
  const { customerId } = route.params;

  const fetchLedger = useCallback(async (id: string) => {
    const res = await fetchCustomerLedger(id);
    return { party: res.customer, transactions: res.transactions };
  }, []);

  return (
    <PartyLedgerView
      partyKind="customer"
      partyId={customerId}
      fetchLedger={fetchLedger}
      updateParty={updateCustomer}
    />
  );
};
