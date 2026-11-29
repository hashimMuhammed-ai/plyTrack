import { Injectable } from '@nestjs/common';
import { ParsedEntry, PartyMatch } from '@plywood/shared-types';
import { scoreNameMatch } from '../common/party.util';
import { PrismaService } from '../prisma/prisma.service';

export type PartyKind = 'customer' | 'supplier';

export interface PartyMatchResult {
  matches: PartyMatch[];
  needsClarification: boolean;
  question?: string;
}

const MAX_FUZZY_MATCHES = 5;

/**
 * Matches an extracted party name against existing records (exact first, then fuzzy).
 * Never silently merges a close match or silently creates a new party.
 */
export function matchPartyName(
  extractedName: string,
  records: PartyMatch[],
  partyKind: PartyKind
): PartyMatchResult {
  const trimmed = extractedName.trim();
  if (!trimmed) {
    return { matches: [], needsClarification: false };
  }

  const scored = records
    .map((record) => ({
      record,
      score: scoreNameMatch(trimmed, record.name),
    }))
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.record.name.localeCompare(b.record.name)
    );

  const exactMatches = scored
    .filter((entry) => entry.score === 100)
    .map((entry) => entry.record);

  if (exactMatches.length === 1) {
    return {
      matches: exactMatches,
      needsClarification: false,
    };
  }

  if (exactMatches.length > 1) {
    const names = exactMatches.map((m) => m.name).join(', ');
    return {
      matches: exactMatches.slice(0, MAX_FUZZY_MATCHES),
      needsClarification: true,
      question: `Multiple ${partyKind}s match "${trimmed}" (${names}). Which one did you mean, or is this a new ${partyKind}?`,
    };
  }

  const fuzzyMatches = scored
    .slice(0, MAX_FUZZY_MATCHES)
    .map((entry) => entry.record);

  if (fuzzyMatches.length === 1) {
    return {
      matches: fuzzyMatches,
      needsClarification: true,
      question: `Did you mean ${fuzzyMatches[0].name}, or is this a new ${partyKind}?`,
    };
  }

  if (fuzzyMatches.length > 1) {
    const names = fuzzyMatches.map((m) => m.name).join(', ');
    return {
      matches: fuzzyMatches,
      needsClarification: true,
      question: `Multiple ${partyKind}s match "${trimmed}" (${names}). Which one did you mean, or is this a new ${partyKind}?`,
    };
  }

  return {
    matches: [],
    needsClarification: true,
    question: `No existing ${partyKind} matches "${trimmed}". Is this a new ${partyKind}?`,
  };
}

@Injectable()
export class PartyMatcherService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enriches a parsed entry draft with customerMatches / supplierMatches and
   * clarification questions when a party name is new, close, or ambiguous.
   */
  async matchDraftParties(draft: ParsedEntry): Promise<ParsedEntry> {
    const questions = [...draft.clarificationQuestions];
    let needsClarification = draft.needsClarification;
    let customerMatches = draft.customerMatches;
    let supplierMatches = draft.supplierMatches;

    if (draft.customerName?.trim()) {
      const customers = await this.prisma.customer.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      });
      const result = matchPartyName(
        draft.customerName,
        customers,
        'customer'
      );
      customerMatches = result.matches;
      if (result.needsClarification) {
        needsClarification = true;
        if (result.question && !questions.includes(result.question)) {
          questions.push(result.question);
        }
      }
    }

    if (draft.supplierName?.trim()) {
      const suppliers = await this.prisma.supplier.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      });
      const result = matchPartyName(
        draft.supplierName,
        suppliers,
        'supplier'
      );
      supplierMatches = result.matches;
      if (result.needsClarification) {
        needsClarification = true;
        if (result.question && !questions.includes(result.question)) {
          questions.push(result.question);
        }
      }
    }

    return {
      ...draft,
      ...(customerMatches !== undefined ? { customerMatches } : {}),
      ...(supplierMatches !== undefined ? { supplierMatches } : {}),
      needsClarification,
      clarificationQuestions: questions,
    };
  }
}
