import React, { useCallback } from 'react';
import { RouteProp, useRoute } from '@react-navigation/native';
import { PartyLedgerView } from '../components/PartyLedgerView';
import { AppStackParamList } from '../navigation/types';
import { fetchSupplierLedger, updateSupplier } from '../services/partiesApi';

type SupplierRouteProp = RouteProp<AppStackParamList, 'SupplierDetail'>;

export const SupplierDetailScreen: React.FC = () => {
  const route = useRoute<SupplierRouteProp>();
  const { supplierId } = route.params;

  const fetchLedger = useCallback(async (id: string) => {
    const res = await fetchSupplierLedger(id);
    return { party: res.supplier, transactions: res.transactions };
  }, []);

  return (
    <PartyLedgerView
      partyKind="supplier"
      partyId={supplierId}
      fetchLedger={fetchLedger}
      updateParty={updateSupplier}
    />
  );
};
