import type {
  Destination,
  OfflineDestinationRecord,
  OfflineQueuedAction,
  OfflineTripRecord,
  Trip,
  WeatherForecast,
} from '../types/index.ts';

const DB_NAME = 'nepal-companion-offline-v1';
const DB_VERSION = 1;
const STORE_DESTS = 'destinations';
const STORE_TRIPS = 'trips';
const STORE_QUEUE = 'queue';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DESTS)) {
        db.createObjectStore(STORE_DESTS, { keyPath: 'slug' });
      }
      if (!db.objectStoreNames.contains(STORE_TRIPS)) {
        db.createObjectStore(STORE_TRIPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline database.'));
  });
}

function byteSize(obj: unknown): number {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return JSON.stringify(obj).length;
  }
}

export async function putOfflineDestination(
  destination: Destination,
  weather?: WeatherForecast | null
): Promise<OfflineDestinationRecord> {
  const db = await openOfflineDb();
  const record: OfflineDestinationRecord = {
    slug: destination.slug,
    destination,
    weather: weather ?? null,
    savedAt: new Date().toISOString(),
    bytes: byteSize({ destination, weather }),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DESTS, 'readwrite');
    tx.objectStore(STORE_DESTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return record;
}

export async function getAllOfflineDestinations(): Promise<OfflineDestinationRecord[]> {
  try {
    const db = await openOfflineDb();
    const list = await new Promise<OfflineDestinationRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DESTS, 'readonly');
      const req = tx.objectStore(STORE_DESTS).getAll();
      req.onsuccess = () => resolve((req.result as OfflineDestinationRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.savedAt.localeCompare(a.savedAt, 'en-US'));
  } catch {
    return [];
  }
}

export async function deleteOfflineDestination(slug: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DESTS, 'readwrite');
    tx.objectStore(STORE_DESTS).delete(slug);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putOfflineTrip(trip: Trip): Promise<OfflineTripRecord> {
  const db = await openOfflineDb();
  const record: OfflineTripRecord = {
    id: trip.id || `draft-${Date.now()}`,
    trip: { ...trip, createdAt: undefined, updatedAt: undefined },
    savedAt: new Date().toISOString(),
    bytes: byteSize(trip),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TRIPS, 'readwrite');
    tx.objectStore(STORE_TRIPS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return record;
}

export async function getAllOfflineTrips(): Promise<OfflineTripRecord[]> {
  try {
    const db = await openOfflineDb();
    const list = await new Promise<OfflineTripRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_TRIPS, 'readonly');
      const req = tx.objectStore(STORE_TRIPS).getAll();
      req.onsuccess = () => resolve((req.result as OfflineTripRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.savedAt.localeCompare(a.savedAt, 'en-US'));
  } catch {
    return [];
  }
}

export async function deleteOfflineTrip(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TRIPS, 'readwrite');
    tx.objectStore(STORE_TRIPS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function enqueueOfflineAction(
  action: Omit<OfflineQueuedAction, 'id' | 'createdAt'>
): Promise<OfflineQueuedAction> {
  const db = await openOfflineDb();
  const entry: OfflineQueuedAction = {
    ...action,
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return entry;
}

export async function getAllQueuedActions(): Promise<OfflineQueuedAction[]> {
  try {
    const db = await openOfflineDb();
    const list = await new Promise<OfflineQueuedAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as OfflineQueuedAction[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt, 'en-US'));
  } catch {
    return [];
  }
}

export async function deleteQueuedAction(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearOfflineQueue(): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearOfflineTrips(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TRIPS, 'readwrite');
    tx.objectStore(STORE_TRIPS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
