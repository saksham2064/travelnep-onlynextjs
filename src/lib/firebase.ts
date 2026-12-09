import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import appletFirebaseConfig from '../../firebase-applet-config.json';

function isValidFirestoreDatabaseId(id: string | undefined): id is string {
  if (!id) return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  // Reject Google Analytics measurement IDs (e.g. G-XXXXXXXXXX) accidentally placed in DATABASE_ID
  if (/^G-[A-Z0-9]+$/i.test(trimmed)) return false;
  return true;
}

// Read each NEXT_PUBLIC_FIREBASE_* property statically so Next.js/Turbopack inlines them in client bundles.
const envApiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim();
const envAuthDomain = (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim();
const envProjectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim();
const envAppId = (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim();
const envStorageBucket = (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '').trim();
const envMessagingSenderId = (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '').trim();
const envDatabaseId = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || '').trim();

const hasCompleteEnvConfig = Boolean(envApiKey && envAuthDomain && envProjectId && envAppId);

const hasProvisionedAppletConfig =
  Boolean(appletFirebaseConfig?.projectId) &&
  appletFirebaseConfig.projectId !== 'remixed-project-id' &&
  Boolean(appletFirebaseConfig?.apiKey) &&
  Boolean(appletFirebaseConfig?.authDomain) &&
  Boolean(appletFirebaseConfig?.appId);

const isAiStudioPreview =
  process.env.NEXT_PUBLIC_AISTUDIO_PREVIEW === '1' ||
  (typeof window !== 'undefined' && /^ais-(dev|pre)-.+\.run\.app$/i.test(window.location.hostname));

// On AI Studio preview (*.run.app), prefer the provisioned applet database (firebase-applet-config.json).
// On Vercel and all other deployments, prioritize complete NEXT_PUBLIC_FIREBASE_* env vars atomically.
const useEnvConfig = isAiStudioPreview && hasProvisionedAppletConfig
  ? false
  : hasCompleteEnvConfig || !hasProvisionedAppletConfig;

const requiredConfig = useEnvConfig
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      appId: envAppId,
    }
  : {
      apiKey: appletFirebaseConfig.apiKey.trim(),
      authDomain: appletFirebaseConfig.authDomain.trim(),
      projectId: appletFirebaseConfig.projectId.trim(),
      appId: appletFirebaseConfig.appId.trim(),
    };

const missingEnv = Object.entries(requiredConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key);

if (missingEnv.length > 0) {
  throw new Error(
    `Missing Firebase environment variables: ${missingEnv.join(', ')}. Configure them in your deployment environment.`
  );
}

const config = {
  ...requiredConfig,
  storageBucket:
    (useEnvConfig ? envStorageBucket : appletFirebaseConfig.storageBucket?.trim()) || undefined,
  messagingSenderId:
    (useEnvConfig ? envMessagingSenderId : appletFirebaseConfig.messagingSenderId?.trim()) ||
    undefined,
};

const app = getApps().length > 0 ? getApp() : initializeApp(config);

const rawDatabaseId = useEnvConfig ? envDatabaseId : appletFirebaseConfig.firestoreDatabaseId;
const databaseId = isValidFirestoreDatabaseId(rawDatabaseId) ? rawDatabaseId.trim() : '(default)';

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {});
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_RUNTIME_INFO = {
  source: useEnvConfig ? 'env' : 'applet-config',
  projectId: requiredConfig.projectId,
  authDomain: requiredConfig.authDomain,
  databaseId,
} as const;

export const BOOTSTRAP_ADMIN_EMAIL = 'sakshampaudel58@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function timestampToMs(val: unknown): number | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

// Mandatory startup connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
