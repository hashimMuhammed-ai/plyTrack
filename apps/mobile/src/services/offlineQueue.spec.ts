let mockFileContent: string | null = null;
let mockFileExists = false;

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///mock-docs' },
  File: jest.fn().mockImplementation(() => ({
    get exists() {
      return mockFileExists;
    },
    create: jest.fn(() => {
      mockFileExists = true;
    }),
    text: jest.fn(async () => mockFileContent ?? ''),
    write: jest.fn((content: string) => {
      mockFileExists = true;
      mockFileContent = content;
    }),
  })),
}));

import { ConfirmEntryRequest, TransactionType } from '@plywood/shared-types';
import { ApiError } from './apiClient';
import {
  clearQueue,
  enqueueEntry,
  getQueuedEntries,
  removeQueuedEntry,
  syncQueuedEntries,
} from './offlineQueue';

function makePayload(rawText: string, amount = 1000): ConfirmEntryRequest {
  return {
    type: TransactionType.EXPENSE,
    amount,
    amountPaid: amount,
    categoryId: 'cat-wood',
    date: '2026-11-28',
    rawText,
    needsClarification: false,
    clarificationQuestions: [],
  };
}

describe('offlineQueue', () => {
  beforeEach(() => {
    mockFileContent = null;
    mockFileExists = false;
    jest.clearAllMocks();
  });

  it('enqueues, reads, removes, and clears queued entries', async () => {
    expect(await getQueuedEntries()).toEqual([]);

    const first = await enqueueEntry(makePayload('wood 1000', 1000));
    const second = await enqueueEntry(makePayload('labour 2000', 2000));

    const all = await getQueuedEntries();
    expect(all).toHaveLength(2);
    expect(all[0].id).toBe(first.id);
    expect(all[1].id).toBe(second.id);

    await removeQueuedEntry(first.id);
    const afterRemove = await getQueuedEntries();
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].id).toBe(second.id);

    await clearQueue();
    expect(await getQueuedEntries()).toEqual([]);
  });

  it('syncs all queued entries in FIFO order when online', async () => {
    await enqueueEntry(makePayload('first', 100));
    await enqueueEntry(makePayload('second', 200));

    const sent: string[] = [];
    const sender = jest.fn(async (payload: ConfirmEntryRequest) => {
      sent.push(payload.rawText);
    });

    const result = await syncQueuedEntries(sender);
    expect(result).toEqual({
      syncedCount: 2,
      failedCount: 0,
      remainingCount: 0,
      stoppedOffline: false,
    });
    expect(sent).toEqual(['first', 'second']);
    expect(await getQueuedEntries()).toEqual([]);
  });

  it('stops syncing on network error and keeps remaining entries', async () => {
    await enqueueEntry(makePayload('first', 100));
    await enqueueEntry(makePayload('second', 200));
    await enqueueEntry(makePayload('third', 300));

    const sender = jest
      .fn()
      .mockResolvedValueOnce({ id: 'tx-1' })
      .mockRejectedValueOnce(new ApiError(0, 'Unable to reach server: Network request failed'));

    const result = await syncQueuedEntries(sender);
    expect(result).toEqual({
      syncedCount: 1,
      failedCount: 0,
      remainingCount: 2,
      stoppedOffline: true,
    });
    expect(sender).toHaveBeenCalledTimes(2);

    const remaining = await getQueuedEntries();
    expect(remaining.map((r) => r.payload.rawText)).toEqual(['second', 'third']);
  });

  it('keeps entries that fail with non-network errors and continues syncing', async () => {
    await enqueueEntry(makePayload('bad-entry', 100));
    await enqueueEntry(makePayload('good-entry', 200));

    const sender = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'Category is required'))
      .mockResolvedValueOnce({ id: 'tx-2' });

    const result = await syncQueuedEntries(sender);
    expect(result).toEqual({
      syncedCount: 1,
      failedCount: 1,
      remainingCount: 1,
      stoppedOffline: false,
    });

    const remaining = await getQueuedEntries();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].payload.rawText).toBe('bad-entry');
    expect(remaining[0].lastError).toBe('Category is required');
  });

  it('deduplicates concurrent syncQueuedEntries calls', async () => {
    await enqueueEntry(makePayload('only-once', 500));

    let resolveSend!: () => void;
    const gate = new Promise<void>((resolve) => {
      resolveSend = resolve;
    });
    const sender = jest.fn(() => gate);

    const p1 = syncQueuedEntries(sender);
    const p2 = syncQueuedEntries(sender);
    resolveSend();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
    expect(r1.syncedCount).toBe(1);
  });
});
