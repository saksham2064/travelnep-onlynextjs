import { clearPendingAuthRedirect } from './authHelpers.ts';
import { clearOfflineQueue, clearOfflineTrips } from './offlineDb.ts';

export const ASSISTANT_CHAT_STORAGE_KEY = 'nepal-companion-chats-v1';

export async function clearLocalUserStorage(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(ASSISTANT_CHAT_STORAGE_KEY);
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
