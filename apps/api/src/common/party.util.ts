import {
  CustomerWithBalance,
  SupplierWithBalance,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';
import { z } from 'zod';

export const CreatePartySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(150),
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .nullable()
    .transform((val) => (val === '' ? null : val)),
});

export const UpdatePartySchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(150).optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .optional()
      .nullable()
      .transform((val) => (val === '' ? null : val)),
  })
  .refine((data) => data.name !== undefined || data.phone !== undefined, {
    message: 'At least one of name or phone must be provided',
  });

export type CreatePartyInput = z.infer<typeof CreatePartySchema>;
export type UpdatePartyInput = z.infer<typeof UpdatePartySchema>;

export interface PartyRecord {
  id: string;
  name: string;
  phone: string | null;
  createdAt: Date;
}

export interface TransactionRecord {
  id: string;
  type: string;
  date: Date;
  amount: unknown;
  amountPaid: unknown;
  categoryId: string | null;
  customerId: string | null;
  supplierId: string | null;
  itemName: string | null;
  quantity: unknown;
  unit: string | null;
  rawText: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/** Converts a Prisma Decimal / string / number into integer paise without float drift. */
export function toPaise(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const raw = String(value).trim();
  if (!raw) return 0;

  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const whole = parseInt(wholePart || '0', 10);
  const fracPadded = (fracPart + '00').slice(0, 2);
  const frac = parseInt(fracPadded, 10);
  const total = whole * 100 + frac;
  return negative ? -total : total;
}

/** Converts integer paise back to rupees with at most 2 decimal places. */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** Computes customer balance (they owe us) in rupees from non-deleted transactions. */
export function computeCustomerBalance(
  transactions: Pick<TransactionRecord, 'type' | 'amount' | 'amountPaid' | 'deletedAt'>[]
): number {
  let balancePaise = 0;
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === TransactionType.SALE) {
      balancePaise += toPaise(tx.amount) - toPaise(tx.amountPaid);
    } else if (tx.type === TransactionType.PAYMENT_RECEIVED) {
      balancePaise -= toPaise(tx.amount);
    }
  }
  return paiseToRupees(balancePaise);
}

/** Computes supplier balance (we owe them) in rupees from non-deleted transactions. */
export function computeSupplierBalance(
  transactions: Pick<TransactionRecord, 'type' | 'amount' | 'amountPaid' | 'deletedAt'>[]
): number {
  let balancePaise = 0;
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === TransactionType.EXPENSE) {
      balancePaise += toPaise(tx.amount) - toPaise(tx.amountPaid);
    } else if (tx.type === TransactionType.PAYMENT_MADE) {
      balancePaise -= toPaise(tx.amount);
    }
  }
  return paiseToRupees(balancePaise);
}

/** Serializes a Prisma transaction record into the shared-types DTO. */
export function serializeTransaction(tx: TransactionRecord): Transaction {
  return {
    id: tx.id,
    type: tx.type as TransactionType,
    date: tx.date.toISOString(),
    amount: paiseToRupees(toPaise(tx.amount)),
    amountPaid: paiseToRupees(toPaise(tx.amountPaid)),
    categoryId: tx.categoryId,
    customerId: tx.customerId,
    supplierId: tx.supplierId,
    itemName: tx.itemName,
    quantity: tx.quantity !== null && tx.quantity !== undefined ? Number(tx.quantity) : null,
    unit: tx.unit,
    rawText: tx.rawText,
    notes: tx.notes,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
    deletedAt: tx.deletedAt ? tx.deletedAt.toISOString() : null,
  };
}

/** Serializes a Customer or Supplier with its computed balance. */
export function serializePartyWithBalance(
  party: PartyRecord,
  balance: number
): CustomerWithBalance & SupplierWithBalance {
  return {
    id: party.id,
    name: party.name,
    phone: party.phone,
    createdAt: party.createdAt.toISOString(),
    balance,
  };
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

/** Scores how closely a candidate party name matches a search query (0 = no match, 100 = exact). */
export function scoreNameMatch(query: string, candidate: string): number {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q) return 100;
  if (c === q) return 100;
  if (c.startsWith(q)) return 90;
  if (c.includes(q)) return 75;

  const candidateTokens = c.split(' ');
  const queryTokens = q.split(' ');

  // Token-level prefix or substring match
  if (queryTokens.every((qt) => candidateTokens.some((ct) => ct.startsWith(qt)))) {
    return 70;
  }

  // Fuzzy edit-distance match against full name or individual tokens
  const maxDist = q.length <= 4 ? 1 : 2;
  const fullDist = damerauLevenshtein(q, c);
  if (fullDist <= maxDist) {
    return 60 - fullDist * 10;
  }

  for (const token of candidateTokens) {
    const tokenDist = damerauLevenshtein(q, token);
    if (tokenDist <= maxDist && token.length >= 3) {
      return 55 - tokenDist * 10;
    }
  }

  return 0;
}

/** Filters and ranks party records by case-insensitive and fuzzy name similarity. */
export function filterAndRankByName<T extends { name: string }>(
  items: T[],
  query: string
): T[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [...items].sort((a, b) => a.name.localeCompare(b.name));
  }

  return items
    .map((item) => ({ item, score: scoreNameMatch(trimmed, item.name) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    .map((entry) => entry.item);
}
