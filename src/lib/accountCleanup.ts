import { clearPendingAuthRedirect } from './authHelpers.ts';
import { clearOfflineQueue, clearOfflineTrips } from './offlineDb.ts';

export const ASSISTANT_CHAT_STORAGE_KEY = 'nepal-companion-chats-v1';
export const ASSISTANT_CHAT_STORAGE_PREFIX = 'nepal-companion-chats-v2';
const MAX_STORED_CONVERSATIONS = 20;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  length?: number;
  key?(index: number): string | null;
}

export function getAssistantChatStorageKey(uid?: string | null): string {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  return cleanUid
    ? `${ASSISTANT_CHAT_STORAGE_PREFIX}:user:${cleanUid}`
    : `${ASSISTANT_CHAT_STORAGE_PREFIX}:guest`;
}

export function clearLegacyAssistantChatStorage(storage?: StorageLike | null): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.removeItem(ASSISTANT_CHAT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function loadScopedConversations<
  T extends { id?: unknown; messages?: unknown },
>(storage: StorageLike | null | undefined, uid?: string | null): T[] | null {
  clearLegacyAssistantChatStorage(storage);
  if (!storage) return null;
  try {
    const raw = storage.getItem(getAssistantChatStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed.filter(
      (item): item is T =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        (item as { id: string }).id.length > 0 &&
        Array.isArray((item as { messages?: unknown }).messages)
    );
    return valid.length > 0 ? valid.slice(0, MAX_STORED_CONVERSATIONS) : null;
  } catch {
    return null;
  }
}

export function saveScopedConversations<T>(
  storage: StorageLike | null | undefined,
  uid: string | null | undefined,
  conversations: T[]
): void {
  if (!storage) return;
  clearLegacyAssistantChatStorage(storage);
  try {
    const key = getAssistantChatStorageKey(uid);
    const toSave = conversations.slice(0, MAX_STORED_CONVERSATIONS);
    storage.setItem(key, JSON.stringify(toSave));
  } catch {
    // Ignore storage write errors
  }
}

export async function clearLocalUserStorage(uid?: string | null): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage;
      clearLegacyAssistantChatStorage(storage);
      const cleanUid = typeof uid === 'string' ? uid.trim() : '';
      if (cleanUid) {
        storage.removeItem(getAssistantChatStorageKey(cleanUid));
        storage.removeItem(getAssistantChatStorageKey(null));
      } else {
        const keysToRemove: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k && k.startsWith(`${ASSISTANT_CHAT_STORAGE_PREFIX}:`)) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          storage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  clearPendingAuthRedirect();
  try {
    await clearOfflineTrips();
  } catch {
    // Ignore IndexedDB unavailability
  }
  try {
    await clearOfflineQueue();
  } catch {
    // Ignore IndexedDB unavailability
  }
}
