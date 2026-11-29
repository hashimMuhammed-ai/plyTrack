import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ConfirmEntryRequest } from '@plywood/shared-types';
import { confirmEntry } from './entriesApi';
import { getErrorMessage, isNetworkError } from '../utils/errorMessages';

const QUEUE_STORAGE_KEY = 'plywood_offline_confirm_queue';
const QUEUE_FILENAME = 'plywood_offline_confirm_queue.json';

export interface QueuedConfirmEntry {
  id: string;
  queuedAt: string;
  payload: ConfirmEntryRequest;
  lastError?: string;
}

export interface SyncQueueResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  stoppedOffline: boolean;
}

let inFlightSync: Promise<SyncQueueResult> | null = null;

function createQueueId(): string {
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function readRawQueue(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(QUEUE_STORAGE_KEY);
  }

  const file = new File(Paths.document, QUEUE_FILENAME);
  if (!file.exists) return null;
  return file.text();
}

async function writeRawQueue(content: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QUEUE_STORAGE_KEY, content);
    }
    return;
  }

  const file = new File(Paths.document, QUEUE_FILENAME);
  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }
  file.write(content);
}

/**
 * Returns all locally queued confirmed entries in FIFO order.
 */
export async function getQueuedEntries(): Promise<QueuedConfirmEntry[]> {
  try {
    const raw = await readRawQueue();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedConfirmEntry[]) : [];
  } catch {
    return [];
  }
}

async function saveQueuedEntries(entries: QueuedConfirmEntry[]): Promise<void> {
  await writeRawQueue(JSON.stringify(entries));
}

/**
 * Appends a confirmed entry payload to the local offline queue.
 */
export async function enqueueEntry(
  payload: ConfirmEntryRequest
): Promise<QueuedConfirmEntry> {
  const existing = await getQueuedEntries();
  const entry: QueuedConfirmEntry = {
    id: createQueueId(),
    queuedAt: new Date().toISOString(),
    payload,
  };
  await saveQueuedEntries([...existing, entry]);
  return entry;
}

/**
 * Removes a single entry from the local offline queue by id.
 */
export async function removeQueuedEntry(id: string): Promise<void> {
  const existing = await getQueuedEntries();
  const next = existing.filter((item) => item.id !== id);
  await saveQueuedEntries(next);
}

/**
 * Clears all entries from the local offline queue.
 */
export async function clearQueue(): Promise<void> {
  await saveQueuedEntries([]);
}

/**
 * Attempts to sync all queued entries in FIFO order.
 * Stops early if a network error occurs; deduplicates concurrent calls.
 */
export function syncQueuedEntries(
  sender: (payload: ConfirmEntryRequest) => Promise<unknown> = confirmEntry
): Promise<SyncQueueResult> {
  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = (async () => {
    const queue = await getQueuedEntries();
    if (queue.length === 0) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingCount: 0,
        stoppedOffline: false,
      };
    }

    const remaining: QueuedConfirmEntry[] = [];
    let syncedCount = 0;
    let failedCount = 0;
    let stoppedOffline = false;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await sender(item.payload);
        syncedCount += 1;
      } catch (err) {
        if (isNetworkError(err)) {
          stoppedOffline = true;
          remaining.push(...queue.slice(i));
          break;
        }
        failedCount += 1;
        remaining.push({
          ...item,
          lastError: getErrorMessage(err, 'Failed to sync queued entry.'),
        });
      }
    }

    await saveQueuedEntries(remaining);

    return {
      syncedCount,
      failedCount,
      remainingCount: remaining.length,
      stoppedOffline,
    };
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}
