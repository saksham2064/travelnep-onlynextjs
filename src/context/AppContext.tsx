'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  SEED_BUSINESSES,
  SEED_DESTINATIONS,
  SEED_REPORTS,
  SEED_REVIEWS,
} from '../data/nepalData.ts';
import {
  classifyFirebaseAuthError,
  clearPendingAuthRedirect,
  isEmbeddedIframe,
  peekPendingAuthRedirect,
  sanitizeReturnPath,
  savePendingAuthRedirect,
  type GoogleAuthIntent,
} from '../lib/authHelpers.ts';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import {
  clearOfflineQueue,
  deleteOfflineDestination,
  deleteOfflineTrip,
  enqueueOfflineAction,
  getAllOfflineDestinations,
  getAllOfflineTrips,
  getAllQueuedActions,
  putOfflineDestination,
  putOfflineTrip,
} from '../lib/offlineDb.ts';
import type {
  AppRoute,
  AuditLog,
  Business,
  ConditionReport,
  Destination,
  ModerationStatus,
  OfflineDestinationRecord,
  OfflineQueuedAction,
  OfflineTripRecord,
  ReportConfidence,
  ReportStatus,
  Review,
  SavedDestination,
  Trip,
  UserProfile,
  VerificationStatus,
  WeatherForecast,
} from '../types/index.ts';

function parseRouteFromPath(
  rawPathname: string | null,
  params: URLSearchParams | null
): AppRoute {
  const pathname = (rawPathname || '/').replace(/\/+$/, '') || '/';

  if (pathname === '/' || pathname === '') return { page: 'home' };
  if (pathname === '/explore') {
    const budgetRaw = params?.get('budget');
    const budget =
      budgetRaw === 'budget' || budgetRaw === 'mid-range' || budgetRaw === 'luxury'
        ? budgetRaw
        : undefined;
    const maxDaysRaw = params?.get('maxDays');
    const maxDaysNum = maxDaysRaw ? Number(maxDaysRaw) : NaN;
    return {
      page: 'explore',
      query: params?.get('q') || undefined,
      region: params?.get('region') || undefined,
      budget,
      category: params?.get('category') || undefined,
      month: params?.get('month') || undefined,
      maxDays: Number.isFinite(maxDaysNum) && maxDaysNum > 0 ? Math.floor(maxDaysNum) : undefined,
    };
  }
  if (pathname.startsWith('/destinations/')) {
    const slug = decodeURIComponent(pathname.slice('/destinations/'.length)).trim();
    return slug ? { page: 'destination', slug } : { page: 'explore' };
  }
  if (pathname === '/planner') return { page: 'planner', addSlug: params?.get('add') || undefined };
  if (pathname === '/directory') {
    return { page: 'directory', destinationSlug: params?.get('dest') || undefined };
  }
  if (pathname.startsWith('/directory/')) {
    const id = decodeURIComponent(pathname.slice('/directory/'.length)).trim();
    return id ? { page: 'businessDetail', id } : { page: 'directory' };
  }
  if (pathname === '/assistant') {
    return { page: 'assistant', prompt: params?.get('prompt') || undefined };
  }
  if (pathname === '/offline') return { page: 'offline' };
  if (pathname === '/business') return { page: 'business' };
  if (pathname === '/admin') return { page: 'admin' };
  if (pathname === '/account') return { page: 'account' };
  return { page: 'home' };
}

function routeToUrl(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '/';
    case 'explore': {
      const qs = new URLSearchParams();
      if (route.query) qs.set('q', route.query);
      if (route.region && route.region !== 'all') qs.set('region', route.region);
      if (route.budget) qs.set('budget', route.budget);
      if (route.category && route.category !== 'all') qs.set('category', route.category);
      if (route.month && route.month !== 'all') qs.set('month', route.month);
      if (route.maxDays && route.maxDays > 0) qs.set('maxDays', String(route.maxDays));
      const str = qs.toString();
      return str ? `/explore?${str}` : '/explore';
    }
    case 'destination':
      return `/destinations/${encodeURIComponent(route.slug)}`;
    case 'planner':
      return route.addSlug ? `/planner?add=${encodeURIComponent(route.addSlug)}` : '/planner';
    case 'directory':
      return route.destinationSlug
        ? `/directory?dest=${encodeURIComponent(route.destinationSlug)}`
        : '/directory';
    case 'businessDetail':
      return `/directory/${encodeURIComponent(route.id)}`;
    case 'assistant':
      return route.prompt ? `/assistant?prompt=${encodeURIComponent(route.prompt)}` : '/assistant';
    case 'offline':
      return '/offline';
    case 'business':
      return '/business';
    case 'admin':
      return '/admin';
    case 'account':
      return '/account';
  }
}

export interface ToastNotice {
  id: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
}

interface GoogleAuthOptions {
  intent?: GoogleAuthIntent;
  redirectPath?: string;
}

interface AppContextValue {
  route: AppRoute;
  navigate: (next: AppRoute) => void;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  isAdmin: boolean;
  profile: UserProfile | null;
  signInWithGoogle: (options?: GoogleAuthOptions) => Promise<void>;
  signUpWithGoogle: (options?: { redirectPath?: string }) => Promise<void>;
  signOutUser: () => Promise<void>;
  saveUserProfile: (patch: Partial<UserProfile>) => Promise<void>;
  deleteAccountData: () => Promise<void>;

  destinations: Destination[];
  fsDestinationSlugs: string[];
  upsertDestination: (dest: Destination) => Promise<void>;
  deleteDestination: (slug: string) => Promise<void>;

  businesses: Business[];
  createBusiness: (
    data: Omit<
      Business,
      | 'id'
      | 'ownerId'
      | 'verificationStatus'
      | 'isVerified'
      | 'viewCount'
      | 'enquiryCount'
      | 'createdAt'
      | 'updatedAt'
      | 'isSeed'
    >
  ) => Promise<string>;
  updateBusiness: (
    id: string,
    patch: Omit<
      Business,
      | 'id'
      | 'ownerId'
      | 'verificationStatus'
      | 'isVerified'
      | 'viewCount'
      | 'enquiryCount'
      | 'createdAt'
      | 'updatedAt'
      | 'isSeed'
    >
  ) => Promise<void>;
  deleteBusiness: (id: string) => Promise<void>;
  moderateBusiness: (id: string, status: VerificationStatus) => Promise<void>;

  trips: Trip[];
  activePlannerTrip: Partial<Trip> | null;
  setActivePlannerTrip: (trip: Partial<Trip> | null) => void;
  saveTrip: (trip: Omit<Trip, 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  deleteTrip: (id: string) => Promise<void>;

  savedSlugs: string[];
  savedRecords: SavedDestination[];
  toggleSaveDestination: (slug: string, name: string) => Promise<void>;

  reviews: Review[];
  addReview: (data: {
    targetType: 'destination' | 'business';
    targetId: string;
    businessOwnerId?: string;
    rating: number;
    title: string;
    body: string;
    visitMonth?: string;
  }) => Promise<void>;
  updateReview: (
    id: string,
    patch: { rating: number; title: string; body: string; visitMonth?: string }
  ) => Promise<void>;
  deleteReview: (id: string) => Promise<void>;
  replyToReview: (id: string, businessResponse: string) => Promise<void>;
  moderateReview: (id: string, status: ModerationStatus) => Promise<void>;

  reports: ConditionReport[];
  submitReport: (data: {
    category: ConditionReport['category'];
    targetSlug: string;
    locationName: string;
    description: string;
  }) => Promise<void>;
  moderateReport: (
    id: string,
    patch: { status: ReportStatus; confidence: ReportConfidence; adminNotes: string; expiresAt?: string }
  ) => Promise<void>;

  auditLogs: AuditLog[];
  logAdminAction: (action: string, targetCollection: string, targetId: string, summary: string) => Promise<void>;

  offlineDestinations: OfflineDestinationRecord[];
  offlineTrips: OfflineTripRecord[];
  queuedActions: OfflineQueuedAction[];
  saveDestinationOffline: (dest: Destination, weather?: WeatherForecast | null) => Promise<void>;
  removeDestinationOffline: (slug: string) => Promise<void>;
  saveTripOffline: (trip: Trip) => Promise<void>;
  removeTripOffline: (id: string) => Promise<void>;
  clearQueuedOfflineActions: () => Promise<void>;
  refreshOfflineVault: () => Promise<void>;

  toast: ToastNotice | null;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
  clearToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function genDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = useMemo(
    () => parseRouteFromPath(pathname, searchParams),
    [pathname, searchParams]
  );
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [adminDocExists, setAdminDocExists] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const authBusyRef = useRef(false);
  const profileEnsurePromiseRef = useRef<{
    uid: string;
    promise: Promise<{ isNewUser: boolean }>;
  } | null>(null);
  const redirectCheckedRef = useRef(false);

  const [fsDestinations, setFsDestinations] = useState<Destination[]>([]);
  const [fsPublicBusinesses, setFsPublicBusinesses] = useState<Business[]>([]);
  const [fsOwnedBusinesses, setFsOwnedBusinesses] = useState<Business[]>([]);
  const [fsAllBusinesses, setFsAllBusinesses] = useState<Business[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activePlannerTrip, setActivePlannerTrip] = useState<Partial<Trip> | null>(null);
  const [savedRecords, setSavedRecords] = useState<SavedDestination[]>([]);
  const [fsReviews, setFsReviews] = useState<Review[]>([]);
  const [fsReports, setFsReports] = useState<ConditionReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [offlineDestinations, setOfflineDestinations] = useState<OfflineDestinationRecord[]>([]);
  const [offlineTrips, setOfflineTrips] = useState<OfflineTripRecord[]>([]);
  const [queuedActions, setQueuedActions] = useState<OfflineQueuedAction[]>([]);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'neutral') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const navigate = useCallback(
    (next: AppRoute) => {
      const url = routeToUrl(next);
      router.push(url);
    },
    [router]
  );

  const refreshOfflineVault = useCallback(async () => {
    const [dests, trs, q] = await Promise.all([
      getAllOfflineDestinations(),
      getAllOfflineTrips(),
      getAllQueuedActions(),
    ]);
    setOfflineDestinations(dests);
    setOfflineTrips(trs);
    setQueuedActions(q);
  }, []);

  useEffect(() => {
    void refreshOfflineVault();
  }, [refreshOfflineVault]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setAdminDocExists(false);
        setProfile(null);
        setTrips([]);
        setSavedRecords([]);
        setFsOwnedBusinesses([]);
        setFsAllBusinesses([]);
        setAuditLogs([]);
      }
    });
    return unsub;
  }, []);

  const isBootstrapAdmin = Boolean(
    user?.emailVerified &&
      user.email &&
      user.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
  );
  const isAdmin = isBootstrapAdmin || adminDocExists;

  const uid = user?.uid ?? null;
  const isVerifiedSignedIn = Boolean(user?.emailVerified);

  // Admin registry check
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSignedIn) return;
    let active = true;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'admins', uid));
        if (active) setAdminDocExists(snap.exists());
      } catch {
        if (active) setAdminDocExists(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authReady, uid, isVerifiedSignedIn]);

  // Public catalog reads (bounded one-time reads / verified public streams)
  useEffect(() => {
    if (!authReady) return;
    const unsubDest = onSnapshot(
      query(collection(db, 'destinations'), limit(200)),
      (snap) => {
        setFsDestinations(snap.docs.map((d) => ({ ...(d.data() as Destination), slug: d.id })));
      },
      (err) => {
        console.warn('Destinations read notice:', err.message);
      }
    );

    const unsubBiz = onSnapshot(
      query(
        collection(db, 'businesses'),
        where('isVerified', '==', true),
        where('verificationStatus', '==', 'verified'),
        limit(60)
      ),
      (snap) => {
        setFsPublicBusinesses(snap.docs.map((d) => ({ ...(d.data() as Business), id: d.id })));
      },
      (err) => {
        console.warn('Public businesses read notice:', err.message);
      }
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), where('moderationStatus', '==', 'approved'), limit(80)),
      (snap) => {
        setFsReviews(snap.docs.map((d) => ({ ...(d.data() as Review), id: d.id })));
      },
      (err) => {
        console.warn('Reviews read notice:', err.message);
      }
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), where('status', 'in', ['open', 'verified']), limit(60)),
      (snap) => {
        setFsReports(snap.docs.map((d) => ({ ...(d.data() as ConditionReport), id: d.id })));
      },
      (err) => {
        console.warn('Reports read notice:', err.message);
      }
    );

    return () => {
      unsubDest();
      unsubBiz();
      unsubReviews();
      unsubReports();
    };
  }, [authReady]);

  // Authenticated private user streams
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSignedIn) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubTrips = onSnapshot(
      query(collection(db, 'trips'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        setTrips(snap.docs.map((d) => ({ ...(d.data() as Trip), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'trips');
      }
    );

    const unsubSaved = onSnapshot(
      query(collection(db, 'savedDestinations'), where('userId', '==', uid), limit(60)),
      (snap) => {
        setSavedRecords(snap.docs.map((d) => ({ ...(d.data() as SavedDestination), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'savedDestinations');
      }
    );

    const unsubOwnedBiz = onSnapshot(
      query(collection(db, 'businesses'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        setFsOwnedBusinesses(snap.docs.map((d) => ({ ...(d.data() as Business), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    return () => {
      unsubProfile();
      unsubTrips();
      unsubSaved();
      unsubOwnedBiz();
    };
  }, [authReady, uid, isVerifiedSignedIn]);

  // Admin-only full streams
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSignedIn || !isAdmin) {
      setFsAllBusinesses([]);
      setAuditLogs([]);
      return;
    }

    const unsubAllBiz = onSnapshot(
      query(collection(db, 'businesses'), limit(100)),
      (snap) => {
        setFsAllBusinesses(snap.docs.map((d) => ({ ...(d.data() as Business), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    const unsubAllReviews = onSnapshot(
      query(collection(db, 'reviews'), limit(100)),
      (snap) => {
        setFsReviews(snap.docs.map((d) => ({ ...(d.data() as Review), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reviews');
      }
    );

    const unsubAllReports = onSnapshot(
      query(collection(db, 'reports'), limit(100)),
      (snap) => {
        setFsReports(snap.docs.map((d) => ({ ...(d.data() as ConditionReport), id: d.id })));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reports');
      }
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), limit(80)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }));
        list.sort((a, b) => {
          const at = (a.createdAt as { seconds?: number })?.seconds ?? 0;
          const bt = (b.createdAt as { seconds?: number })?.seconds ?? 0;
          return bt - at;
        });
        setAuditLogs(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'auditLogs');
      }
    );

    return () => {
      unsubAllBiz();
      unsubAllReviews();
      unsubAllReports();
      unsubAudit();
    };
  }, [authReady, uid, isAdmin]);

  // Merge Firestore destinations on top of authoritative seed records
  const destinations = useMemo(() => {
    const map = new Map<string, Destination>();
    for (const d of SEED_DESTINATIONS) map.set(d.slug, d);
    for (const d of fsDestinations) {
      const base = map.get(d.slug);
      map.set(d.slug, base ? { ...base, ...d } : d);
    }
    return Array.from(map.values());
  }, [fsDestinations]);

  const fsDestinationSlugs = useMemo(
    () => fsDestinations.map((d) => d.slug),
    [fsDestinations]
  );

  // Merge Firestore businesses + seed verified businesses
  const businesses = useMemo(() => {
    const map = new Map<string, Business>();
    for (const b of SEED_BUSINESSES) map.set(b.id, b);
    for (const b of fsPublicBusinesses) map.set(b.id, b);
    for (const b of fsOwnedBusinesses) map.set(b.id, b);
    for (const b of fsAllBusinesses) map.set(b.id, b);
    return Array.from(map.values());
  }, [fsPublicBusinesses, fsOwnedBusinesses, fsAllBusinesses]);

  const reviews = useMemo(() => {
    const map = new Map<string, Review>();
    for (const r of SEED_REVIEWS) map.set(r.id, r);
    for (const r of fsReviews) map.set(r.id, r);
    return Array.from(map.values());
  }, [fsReviews]);

  const reports = useMemo(() => {
    const map = new Map<string, ConditionReport>();
    for (const r of SEED_REPORTS) map.set(r.id, r);
    for (const r of fsReports) map.set(r.id, r);
    return Array.from(map.values());
  }, [fsReports]);

  const savedSlugs = useMemo(
    () => savedRecords.map((r) => r.destinationSlug),
    [savedRecords]
  );

  const ensureUserProfileDoc = useCallback(
    async (signedInUser: User): Promise<{ isNewUser: boolean }> => {
      if (!signedInUser.emailVerified) {
        return { isNewUser: false };
      }
      if (profileEnsurePromiseRef.current?.uid === signedInUser.uid) {
        return profileEnsurePromiseRef.current.promise;
      }

      const promise = (async (): Promise<{ isNewUser: boolean }> => {
        const ref = doc(db, 'users', signedInUser.uid);
        try {
          const snap = await getDoc(ref);
          if (!snap.exists()) {
            await setDoc(ref, {
              uid: signedInUser.uid,
              email: (signedInUser.email || '').slice(0, 200),
              displayName: (signedInUser.displayName || 'Traveler').slice(0, 120),
              accountType: 'tourist',
              country: '',
              visitorType: '',
              preferredDates: '',
              travelersCount: 2,
              budgetTier: 'mid-range',
              tripDurationDays: 7,
              accommodationType: 'Guesthouse / Lodge',
              travelPace: 'balanced',
              transportPref: 'Mixed overland & flights',
              interests: [],
              accessibilityNotes: '',
              language: 'en',
              onboardingCompleted: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return { isNewUser: true };
          }

          // Preserve existing profile data, roles, onboarding status, and preferences.
          // Only fill displayName if previously blank or generic placeholder.
          const existing = snap.data() as Partial<UserProfile>;
          const googleName = (signedInUser.displayName || '').trim().slice(0, 120);
          if (
            googleName &&
            (!existing.displayName || existing.displayName.trim() === 'Traveler')
          ) {
            await updateDoc(ref, {
              displayName: googleName,
              updatedAt: serverTimestamp(),
            });
          }
          return { isNewUser: false };
        } catch (err) {
          if (profileEnsurePromiseRef.current?.uid === signedInUser.uid) {
            profileEnsurePromiseRef.current = null;
          }
          console.warn('Profile ensure notice:', err);
          return { isNewUser: false };
        }
      })();

      profileEnsurePromiseRef.current = { uid: signedInUser.uid, promise };
      return promise;
    },
    []
  );

  // Backup profile bootstrap for persisted sessions (e.g., page reload while signed in)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    void ensureUserProfileDoc(user);
  }, [authReady, user, ensureUserProfileDoc]);

  const handleAuthSuccess = useCallback(
    async (
      signedInUser: User,
      intent: GoogleAuthIntent,
      redirectTarget?: string | null
    ) => {
      const { isNewUser } = await ensureUserProfileDoc(signedInUser);

      if (!signedInUser.emailVerified) {
        showToast(
          'Signed in with Google, but your Google email is not verified. Verify your email to sync cloud data.',
          'warning'
        );
      } else if (intent === 'signup') {
        showToast(
          isNewUser
            ? 'Account created with Google! Your 50 free welcome credits are activating.'
            : 'Welcome back — signed in to your existing Nepal Companion account.',
          'success'
        );
      } else {
        showToast(
          isNewUser
            ? 'Signed in with Google! Your 50 free welcome credits are activating.'
            : 'Signed in with Google.',
          'success'
        );
      }

      if (redirectTarget) {
        const cleanTarget = sanitizeReturnPath(redirectTarget);
        const currentUrl =
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : pathname || '/';
        if (cleanTarget !== currentUrl) {
          router.replace(cleanTarget);
        }
      }
    },
    [ensureUserProfileDoc, pathname, router, showToast]
  );

  // Process Firebase redirect sign-in result on mount (for popup-blocked / mobile / Safari redirect flow)
  useEffect(() => {
    if (typeof window === 'undefined' || redirectCheckedRef.current) return;
    redirectCheckedRef.current = true;

    let active = true;
    void (async () => {
      try {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
        const result = await getRedirectResult(auth);
        if (!active) return;

        const pending = peekPendingAuthRedirect();
        clearPendingAuthRedirect();

        if (result?.user) {
          await handleAuthSuccess(
            result.user,
            pending?.intent ?? 'signin',
            pending?.returnPath
          );
        }
      } catch (err) {
        clearPendingAuthRedirect();
        if (!active) return;
        const hostname = window.location.hostname || 'this domain';
        const classified = classifyFirebaseAuthError(err, hostname);
        if (classified.category !== 'cancelled' && classified.message) {
          console.error('Google redirect auth error:', classified.code, err);
          showToast(classified.message, 'error');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [handleAuthSuccess, showToast]);

  const logAdminAction = useCallback(
    async (action: string, targetCollection: string, targetId: string, summary: string) => {
      if (!auth.currentUser || !isAdmin) return;
      const id = genDocId('log');
      try {
        await setDoc(doc(db, 'auditLogs', id), {
          actorId: auth.currentUser.uid,
          action: action.slice(0, 80),
          targetCollection: targetCollection.slice(0, 80),
          targetId: targetId.slice(0, 128),
          summary: summary.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
      }
    },
    [isAdmin]
  );

  const runGoogleAuthFlow = useCallback(
    async (options?: GoogleAuthOptions) => {
      if (authBusyRef.current) return;
      const intent: GoogleAuthIntent = options?.intent === 'signup' ? 'signup' : 'signin';
      const currentUrl =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : pathname || '/';
      const returnPath = sanitizeReturnPath(options?.redirectPath ?? currentUrl);
      const hostname =
        typeof window !== 'undefined' ? window.location.hostname || 'this domain' : 'this domain';

      authBusyRef.current = true;
      setAuthBusy(true);
      try {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
        const cred = await signInWithPopup(auth, googleProvider);
        clearPendingAuthRedirect();
        await handleAuthSuccess(cred.user, intent, options?.redirectPath ? returnPath : null);
      } catch (err) {
        const classified = classifyFirebaseAuthError(err, hostname);

        if (classified.category === 'cancelled') {
          if (classified.code === 'auth/popup-closed-by-user') {
            showToast('Sign-in was cancelled before completing.', 'neutral');
          }
          return;
        }

        if (classified.shouldFallbackToRedirect) {
          if (isEmbeddedIframe()) {
            showToast(
              'Sign-in popup was blocked in this embedded preview. Allow popups for this site or open the app in a standalone browser tab to sign in with Google.',
              'error'
            );
            return;
          }

          try {
            savePendingAuthRedirect(intent, returnPath);
            showToast('Opening Google sign-in redirect…', 'neutral');
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            clearPendingAuthRedirect();
            const redirectClassified = classifyFirebaseAuthError(redirectErr, hostname);
            console.error('Google redirect fallback error:', redirectClassified.code, redirectErr);
            showToast(redirectClassified.message, 'error');
            return;
          }
        }

        console.error('Google auth error:', classified.code, err);
        showToast(classified.message, 'error');
      } finally {
        authBusyRef.current = false;
        setAuthBusy(false);
      }
    },
    [handleAuthSuccess, pathname, showToast]
  );

  const signInWithGoogle = useCallback(
    async (options?: GoogleAuthOptions) => {
      await runGoogleAuthFlow({
        intent: options?.intent ?? 'signin',
        redirectPath: options?.redirectPath,
      });
    },
    [runGoogleAuthFlow]
  );

  const signUpWithGoogle = useCallback(
    async (options?: { redirectPath?: string }) => {
      await runGoogleAuthFlow({
        intent: 'signup',
        redirectPath: options?.redirectPath,
      });
    },
    [runGoogleAuthFlow]
  );

  const signOutUser = useCallback(async () => {
    clearPendingAuthRedirect();
    profileEnsurePromiseRef.current = null;
    await signOut(auth);
    showToast('Signed out.', 'neutral');
  }, [showToast]);

  const saveUserProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      if (!auth.currentUser) {
        showToast('Sign in with Google to save your preferences.', 'warning');
        return;
      }
      const ref = doc(db, 'users', auth.currentUser.uid);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            uid: auth.currentUser.uid,
            email: (auth.currentUser.email || '').slice(0, 200),
            displayName: (patch.displayName ?? auth.currentUser.displayName ?? 'Traveler').slice(0, 120),
            accountType: patch.accountType === 'business' ? 'business' : 'tourist',
            country: (patch.country ?? '').slice(0, 80),
            visitorType: patch.visitorType ?? '',
            preferredDates: (patch.preferredDates ?? '').slice(0, 100),
            travelersCount: Math.max(1, Math.min(30, Math.round(patch.travelersCount ?? 2))),
            budgetTier: patch.budgetTier ?? 'mid-range',
            tripDurationDays: Math.max(1, Math.min(60, Math.round(patch.tripDurationDays ?? 7))),
            accommodationType: (patch.accommodationType ?? '').slice(0, 80),
            travelPace: patch.travelPace ?? 'balanced',
            transportPref: (patch.transportPref ?? '').slice(0, 80),
            interests: (patch.interests ?? []).slice(0, 20),
            accessibilityNotes: (patch.accessibilityNotes ?? '').slice(0, 500),
            language: (patch.language ?? 'en').slice(0, 20),
            onboardingCompleted: Boolean(patch.onboardingCompleted),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
          if (patch.displayName !== undefined) allowed.displayName = patch.displayName.slice(0, 120);
          if (patch.accountType !== undefined) allowed.accountType = patch.accountType;
          if (patch.country !== undefined) allowed.country = patch.country.slice(0, 80);
          if (patch.visitorType !== undefined) allowed.visitorType = patch.visitorType;
          if (patch.preferredDates !== undefined) allowed.preferredDates = patch.preferredDates.slice(0, 100);
          if (patch.travelersCount !== undefined) {
            allowed.travelersCount = Math.max(1, Math.min(30, Math.round(patch.travelersCount)));
          }
          if (patch.budgetTier !== undefined) allowed.budgetTier = patch.budgetTier;
          if (patch.tripDurationDays !== undefined) {
            allowed.tripDurationDays = Math.max(1, Math.min(60, Math.round(patch.tripDurationDays)));
          }
          if (patch.accommodationType !== undefined) {
            allowed.accommodationType = patch.accommodationType.slice(0, 80);
          }
          if (patch.travelPace !== undefined) allowed.travelPace = patch.travelPace;
          if (patch.transportPref !== undefined) allowed.transportPref = patch.transportPref.slice(0, 80);
          if (patch.interests !== undefined) allowed.interests = patch.interests.slice(0, 20);
          if (patch.accessibilityNotes !== undefined) {
            allowed.accessibilityNotes = patch.accessibilityNotes.slice(0, 500);
          }
          if (patch.language !== undefined) allowed.language = patch.language.slice(0, 20);
          if (patch.onboardingCompleted !== undefined) {
            allowed.onboardingCompleted = Boolean(patch.onboardingCompleted);
          }
          await updateDoc(ref, allowed);
        }
        showToast('Preferences saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${auth.currentUser.uid}`);
      }
    },
    [showToast]
  );

  const deleteAccountData = useCallback(async () => {
    if (!auth.currentUser) return;
    const myUid = auth.currentUser.uid;
    try {
      const myTrips = await getDocs(query(collection(db, 'trips'), where('ownerId', '==', myUid), limit(50)));
      for (const d of myTrips.docs) await deleteDoc(d.ref);

      const mySaved = await getDocs(
        query(collection(db, 'savedDestinations'), where('userId', '==', myUid), limit(80))
      );
      for (const d of mySaved.docs) await deleteDoc(d.ref);

      const myPrompts = await getDocs(
        query(collection(db, 'custom_prompts'), where('owner_id', '==', myUid), limit(50))
      );
      for (const d of myPrompts.docs) await deleteDoc(d.ref);

      await deleteDoc(doc(db, 'users', myUid));
      await signOut(auth);
      showToast('Your profile, trips, bookmarks, and saved personas have been deleted.', 'success');
      navigate({ page: 'home' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${myUid}`);
    }
  }, [navigate, showToast]);

  const upsertDestination = useCallback(
    async (dest: Destination) => {
      if (!auth.currentUser || !isAdmin) return;
      const cleanSlug = dest.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      const payload: Record<string, unknown> = {
        slug: cleanSlug,
        name: dest.name.trim().slice(0, 140),
        region: dest.region.trim().slice(0, 80),
        category: dest.category.trim().slice(0, 60),
        climate: dest.climate.trim().slice(0, 60),
        shortDescription: dest.shortDescription.trim().slice(0, 360),
        description: dest.description.trim().slice(0, 4000),
        imageUrl: (dest.imageUrl || '').trim().slice(0, 1000),
        lat: Number(dest.lat),
        lng: Number(dest.lng),
        elevationM: Math.max(50, Math.min(8850, Math.round(Number(dest.elevationM) || 1400))),
        budgetTier: dest.budgetTier,
        minDailyNpr: Math.max(0, Math.round(Number(dest.minDailyNpr) || 0)),
        maxDailyNpr: Math.max(
          Math.round(Number(dest.minDailyNpr) || 0),
          Math.round(Number(dest.maxDailyNpr) || 0)
        ),
        recommendedDays: Math.max(1, Math.min(30, Math.round(Number(dest.recommendedDays) || 3))),
        visitDurationLabel: dest.visitDurationLabel.trim().slice(0, 60),
        difficulty: dest.difficulty.trim().slice(0, 40),
        bestMonths: dest.bestMonths.slice(0, 12),
        tags: dest.tags.slice(0, 20),
        thingsToDo: dest.thingsToDo.slice(0, 20),
        howToReach: dest.howToReach.trim().slice(0, 1000),
        travelRequirements: dest.travelRequirements.trim().slice(0, 1000),
        entryFeeNote: dest.entryFeeNote.trim().slice(0, 600),
        nearbySlugs: dest.nearbySlugs.slice(0, 10),
        rating: Math.max(
          0,
          Math.min(5, Number.isFinite(Number(dest.rating)) ? Number(dest.rating) : 0)
        ),
        popularityScore: Math.max(0, Math.min(100, Math.round(Number(dest.popularityScore) || 75))),
        featured: Boolean(dest.featured),
        sourceName: dest.sourceName.trim().slice(0, 160),
        lastVerifiedAt: dest.lastVerifiedAt.trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      };
      if (dest.imagePublicId) {
        payload.imagePublicId = dest.imagePublicId.slice(0, 300);
      }
      try {
        await setDoc(doc(db, 'destinations', cleanSlug), payload);
        await logAdminAction(
          'upsert_destination',
          'destinations',
          cleanSlug,
          `Updated destination "${dest.name}" (verified ${dest.lastVerifiedAt})`
        );
        showToast(`Saved destination "${dest.name}".`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `destinations/${cleanSlug}`);
      }
    },
    [isAdmin, logAdminAction, showToast]
  );

  const cleanupCloudinaryAsset = useCallback(async (publicId?: string) => {
    if (!publicId || !auth.currentUser) return;
    try {
      const token = await auth.currentUser.getIdToken();
      await fetch('/api/v1/cloudinary/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ publicId }),
      });
    } catch {
      // Best-effort asset cleanup; Firestore deletion has already succeeded.
    }
  }, []);

  const deleteDestination = useCallback(
    async (slug: string) => {
      if (!auth.currentUser || !isAdmin) return;
      const existing = fsDestinations.find((d) => d.slug === slug);
      const isSeedOverride = SEED_DESTINATIONS.some((d) => d.slug === slug);
      try {
        await deleteDoc(doc(db, 'destinations', slug));
        if (existing?.imagePublicId) {
          void cleanupCloudinaryAsset(existing.imagePublicId);
        }
        await logAdminAction(
          isSeedOverride ? 'revert_destination_override' : 'delete_destination',
          'destinations',
          slug,
          isSeedOverride
            ? `Reverted custom Firestore override for seed destination "${existing?.name || slug}"`
            : `Deleted custom destination "${existing?.name || slug}"`
        );
        showToast(
          isSeedOverride
            ? `Reverted "${existing?.name || slug}" back to default curated copy.`
            : `Deleted destination "${existing?.name || slug}".`,
          'neutral'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `destinations/${slug}`);
      }
    },
    [cleanupCloudinaryAsset, fsDestinations, isAdmin, logAdminAction, showToast]
  );

  const createBusiness: AppContextValue['createBusiness'] = useCallback(
    async (data) => {
      if (!auth.currentUser) throw new Error('Sign in required.');
      const id = genDocId('biz');
      const minP = Math.max(0, Math.round(Number(data.minPriceNpr) || 0));
      const maxP = Math.max(minP, Math.round(Number(data.maxPriceNpr) || minP));
      const payload: Record<string, unknown> = {
        ownerId: auth.currentUser.uid,
        name: data.name.trim().slice(0, 140),
        category: data.category,
        region: data.region.trim().slice(0, 80),
        destinationSlug: data.destinationSlug.trim().toLowerCase(),
        description: data.description.trim().slice(0, 2000),
        priceRange: data.priceRange,
        minPriceNpr: minP,
        maxPriceNpr: maxP,
        contactPhone: data.contactPhone.trim().slice(0, 40),
        whatsapp: data.whatsapp.trim().slice(0, 40),
        bookingUrl: data.bookingUrl.trim().slice(0, 500),
        bookingInstructions: data.bookingInstructions.trim().slice(0, 600),
        openingHours: data.openingHours.trim().slice(0, 140),
        facilities: data.facilities.slice(0, 20),
        services: data.services.slice(0, 20),
        lat: Number(data.lat),
        lng: Number(data.lng),
        imageUrl: data.imageUrl.trim().slice(0, 1000),
        availabilityNote: data.availabilityNote.trim().slice(0, 400),
        verificationStatus: 'pending',
        isVerified: false,
        viewCount: 0,
        enquiryCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.imagePublicId) payload.imagePublicId = data.imagePublicId.slice(0, 300);
      try {
        await setDoc(doc(db, 'businesses', id), payload);
        showToast('Listing submitted for admin verification.', 'success');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${id}`);
      }
    },
    [showToast]
  );

  const updateBusiness: AppContextValue['updateBusiness'] = useCallback(
    async (id, data) => {
      if (!auth.currentUser) throw new Error('Sign in required.');
      const minP = Math.max(0, Math.round(Number(data.minPriceNpr) || 0));
      const maxP = Math.max(minP, Math.round(Number(data.maxPriceNpr) || minP));
      const patch: Record<string, unknown> = {
        name: data.name.trim().slice(0, 140),
        category: data.category,
        region: data.region.trim().slice(0, 80),
        destinationSlug: data.destinationSlug.trim().toLowerCase(),
        description: data.description.trim().slice(0, 2000),
        priceRange: data.priceRange,
        minPriceNpr: minP,
        maxPriceNpr: maxP,
        contactPhone: data.contactPhone.trim().slice(0, 40),
        whatsapp: data.whatsapp.trim().slice(0, 40),
        bookingUrl: data.bookingUrl.trim().slice(0, 500),
        bookingInstructions: data.bookingInstructions.trim().slice(0, 600),
        openingHours: data.openingHours.trim().slice(0, 140),
        facilities: data.facilities.slice(0, 20),
        services: data.services.slice(0, 20),
        lat: Number(data.lat),
        lng: Number(data.lng),
        imageUrl: data.imageUrl.trim().slice(0, 1000),
        availabilityNote: data.availabilityNote.trim().slice(0, 400),
        verificationStatus: 'pending',
        isVerified: false,
        updatedAt: serverTimestamp(),
      };
      if (data.imagePublicId !== undefined) {
        patch.imagePublicId = (data.imagePublicId || '').slice(0, 300);
      }
      try {
        await updateDoc(doc(db, 'businesses', id), patch);
        showToast('Listing updated and queued for verification.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${id}`);
      }
    },
    [showToast]
  );

  const deleteBusiness = useCallback(
    async (id: string) => {
      const target = businesses.find((b) => b.id === id);
      if (target?.isSeed) {
        showToast('Built-in sample listings cannot be deleted.', 'warning');
        return;
      }
      try {
        await deleteDoc(doc(db, 'businesses', id));
        if (target?.imagePublicId) {
          void cleanupCloudinaryAsset(target.imagePublicId);
        }
        if (isAdmin) {
          await logAdminAction(
            'delete_business',
            'businesses',
            id,
            `Deleted business listing "${target?.name || id}"`
          );
        }
        showToast(`Deleted listing "${target?.name || 'business'}".`, 'neutral');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `businesses/${id}`);
      }
    },
    [businesses, cleanupCloudinaryAsset, isAdmin, logAdminAction, showToast]
  );

  const moderateBusiness = useCallback(
    async (id: string, status: VerificationStatus) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'businesses', id), {
          verificationStatus: status,
          isVerified: status === 'verified',
          updatedAt: serverTimestamp(),
        });
        await logAdminAction(
          `business_${status}`,
          'businesses',
          id,
          `Marked business ${id} as ${status}`
        );
        showToast(`Listing marked as ${status}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${id}`);
      }
    },
    [isAdmin, logAdminAction, showToast]
  );

  const saveTrip: AppContextValue['saveTrip'] = useCallback(
    async (trip) => {
      if (!navigator.onLine) {
        const offlineId = trip.id || genDocId('trip');
        const full: Trip = { ...trip, id: offlineId, ownerId: user?.uid || 'offline' };
        await putOfflineTrip(full);
        await enqueueOfflineAction({
          type: 'save_trip',
          label: `Trip saved offline: ${trip.title}`,
          payload: { id: offlineId, title: trip.title },
        });
        await refreshOfflineVault();
        showToast('Offline: saved trip to your IndexedDB vault and queued sync notice.', 'warning');
        return offlineId;
      }
      if (!auth.currentUser) {
        showToast('Sign in with Google to save itineraries to the cloud.', 'warning');
        throw new Error('Sign in required.');
      }
      const id = trip.id && !trip.id.startsWith('draft-') ? trip.id : genDocId('trip');
      const ref = doc(db, 'trips', id);
      const cleanPayload = {
        title: trip.title.trim().slice(0, 140) || 'Nepal Itinerary',
        startLocation: (trip.startLocation || 'Kathmandu').slice(0, 120),
        region: (trip.region || 'Multi-region').slice(0, 80),
        destinationSlugs: trip.destinationSlugs.slice(0, 20),
        startDate: (trip.startDate || '').slice(0, 20),
        endDate: (trip.endDate || '').slice(0, 20),
        travelers: Math.max(1, Math.min(30, Math.round(trip.travelers || 2))),
        budgetTier: trip.budgetTier,
        currency: trip.currency,
        estimatedTotalNpr: Math.max(0, Math.round(trip.estimatedTotalNpr || 0)),
        interests: trip.interests.slice(0, 20),
        travelStyle: (trip.travelStyle || '').slice(0, 60),
        transportPref: (trip.transportPref || '').slice(0, 60),
        accommodationPref: (trip.accommodationPref || '').slice(0, 60),
        specialRequirements: (trip.specialRequirements || '').slice(0, 600),
        days: trip.days.slice(0, 30),
        status: trip.status || 'planned',
        updatedAt: serverTimestamp(),
      };
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, cleanPayload);
        } else {
          await setDoc(ref, {
            ...cleanPayload,
            ownerId: auth.currentUser.uid,
            createdAt: serverTimestamp(),
          });
        }
        showToast(`Saved trip "${cleanPayload.title}".`, 'success');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `trips/${id}`);
      }
    },
    [refreshOfflineVault, showToast, user?.uid]
  );

  const deleteTrip = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'trips', id));
        showToast('Trip deleted.', 'neutral');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `trips/${id}`);
      }
    },
    [showToast]
  );

  const toggleSaveDestination = useCallback(
    async (slug: string, name: string) => {
      if (!auth.currentUser) {
        showToast('Sign in with Google to bookmark destinations.', 'warning');
        return;
      }
      const existing = savedRecords.find((r) => r.destinationSlug === slug);
      try {
        if (existing) {
          await deleteDoc(doc(db, 'savedDestinations', existing.id));
          showToast(`Removed ${name} from saved destinations.`, 'neutral');
        } else {
          const id = `${auth.currentUser.uid}_${slug}`.slice(0, 128);
          await setDoc(doc(db, 'savedDestinations', id), {
            userId: auth.currentUser.uid,
            destinationSlug: slug,
            destinationName: name.slice(0, 140),
            createdAt: serverTimestamp(),
          });
          showToast(`Bookmarked ${name}.`, 'success');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'savedDestinations');
      }
    },
    [savedRecords, showToast]
  );

  const addReview: AppContextValue['addReview'] = useCallback(
    async (data) => {
      if (!auth.currentUser) {
        showToast('Sign in with Google to post a review.', 'warning');
        return;
      }
      const id = genDocId('rev');
      const payload: Record<string, unknown> = {
        authorId: auth.currentUser.uid,
        authorName: (profile?.displayName || auth.currentUser.displayName || 'Traveler').slice(0, 120),
        targetType: data.targetType,
        targetId: data.targetId.slice(0, 128),
        rating: Math.max(1, Math.min(5, Math.round(data.rating))),
        title: data.title.trim().slice(0, 120),
        body: data.body.trim().slice(0, 1500),
        moderationStatus: 'approved',
        businessResponse: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.businessOwnerId) payload.businessOwnerId = data.businessOwnerId.slice(0, 128);
      if (data.visitMonth) payload.visitMonth = data.visitMonth.trim().slice(0, 40);
      try {
        await setDoc(doc(db, 'reviews', id), payload);
        showToast('Review published.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
      }
    },
    [profile?.displayName, showToast]
  );

  const updateReview: AppContextValue['updateReview'] = useCallback(
    async (id, patch) => {
      try {
        await updateDoc(doc(db, 'reviews', id), {
          rating: Math.max(1, Math.min(5, Math.round(patch.rating))),
          title: patch.title.trim().slice(0, 120),
          body: patch.body.trim().slice(0, 1500),
          ...(patch.visitMonth !== undefined ? { visitMonth: patch.visitMonth.trim().slice(0, 40) } : {}),
          updatedAt: serverTimestamp(),
        });
        showToast('Review updated.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${id}`);
      }
    },
    [showToast]
  );

  const deleteReview = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'reviews', id));
        showToast('Review deleted.', 'neutral');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `reviews/${id}`);
      }
    },
    [showToast]
  );

  const replyToReview = useCallback(
    async (id: string, businessResponse: string) => {
      try {
        await updateDoc(doc(db, 'reviews', id), {
          businessResponse: businessResponse.trim().slice(0, 800),
          updatedAt: serverTimestamp(),
        });
        showToast('Business reply saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${id}`);
      }
    },
    [showToast]
  );

  const moderateReview = useCallback(
    async (id: string, status: ModerationStatus) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'reviews', id), {
          moderationStatus: status,
          updatedAt: serverTimestamp(),
        });
        await logAdminAction(`review_${status}`, 'reviews', id, `Set review ${id} status to ${status}`);
        showToast(`Review marked ${status}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${id}`);
      }
    },
    [isAdmin, logAdminAction, showToast]
  );

  const submitReport: AppContextValue['submitReport'] = useCallback(
    async (data) => {
      if (!navigator.onLine) {
        await enqueueOfflineAction({
          type: 'report',
          label: `Condition report queued: ${data.locationName}`,
          payload: data,
        });
        await refreshOfflineVault();
        showToast('Offline: condition report queued locally.', 'warning');
        return;
      }
      if (!auth.currentUser) {
        showToast('Sign in with Google to submit a condition report.', 'warning');
        return;
      }
      const id = genDocId('rep');
      try {
        await setDoc(doc(db, 'reports', id), {
          reporterId: auth.currentUser.uid,
          reporterType: isAdmin ? 'admin' : profile?.accountType === 'business' ? 'business' : 'tourist',
          category: data.category,
          targetSlug: data.targetSlug.slice(0, 120),
          locationName: data.locationName.trim().slice(0, 140),
          description: data.description.trim().slice(0, 1500),
          status: 'open',
          confidence: 'unverified',
          adminNotes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Thank you — condition report submitted for review.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
      }
    },
    [isAdmin, profile?.accountType, refreshOfflineVault, showToast]
  );

  const moderateReport: AppContextValue['moderateReport'] = useCallback(
    async (id, patch) => {
      if (!isAdmin) return;
      try {
        const update: Record<string, unknown> = {
          status: patch.status,
          confidence: patch.confidence,
          adminNotes: patch.adminNotes.trim().slice(0, 800),
          updatedAt: serverTimestamp(),
        };
        if (patch.expiresAt) update.expiresAt = patch.expiresAt.slice(0, 40);
        await updateDoc(doc(db, 'reports', id), update);
        await logAdminAction(
          `report_${patch.status}`,
          'reports',
          id,
          `Report ${id} set to ${patch.status} (${patch.confidence})`
        );
        showToast(`Report updated (${patch.status}).`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reports/${id}`);
      }
    },
    [isAdmin, logAdminAction, showToast]
  );

  const saveDestinationOffline = useCallback(
    async (dest: Destination, weather?: WeatherForecast | null) => {
      await putOfflineDestination(dest, weather);
      await refreshOfflineVault();
      showToast(`Cached ${dest.name} for offline reading.`, 'success');
    },
    [refreshOfflineVault, showToast]
  );

  const removeDestinationOffline = useCallback(
    async (slug: string) => {
      await deleteOfflineDestination(slug);
      await refreshOfflineVault();
      showToast('Removed destination from offline vault.', 'neutral');
    },
    [refreshOfflineVault, showToast]
  );

  const saveTripOffline = useCallback(
    async (trip: Trip) => {
      await putOfflineTrip(trip);
      await refreshOfflineVault();
      showToast(`Cached "${trip.title}" for offline access.`, 'success');
    },
    [refreshOfflineVault, showToast]
  );

  const removeTripOffline = useCallback(
    async (id: string) => {
      await deleteOfflineTrip(id);
      await refreshOfflineVault();
      showToast('Removed trip from offline vault.', 'neutral');
    },
    [refreshOfflineVault, showToast]
  );

  const clearQueuedOfflineActions = useCallback(async () => {
    await clearOfflineQueue();
    await refreshOfflineVault();
    showToast('Cleared queued offline notices.', 'neutral');
  }, [refreshOfflineVault, showToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      navigate,
      user,
      authReady,
      authBusy,
      isAdmin,
      profile,
      signInWithGoogle,
      signUpWithGoogle,
      signOutUser,
      saveUserProfile,
      deleteAccountData,
      destinations,
      fsDestinationSlugs,
      upsertDestination,
      deleteDestination,
      businesses,
      createBusiness,
      updateBusiness,
      deleteBusiness,
      moderateBusiness,
      trips,
      activePlannerTrip,
      setActivePlannerTrip,
      saveTrip,
      deleteTrip,
      savedSlugs,
      savedRecords,
      toggleSaveDestination,
      reviews,
      addReview,
      updateReview,
      deleteReview,
      replyToReview,
      moderateReview,
      reports,
      submitReport,
      moderateReport,
      auditLogs,
      logAdminAction,
      offlineDestinations,
      offlineTrips,
      queuedActions,
      saveDestinationOffline,
      removeDestinationOffline,
      saveTripOffline,
      removeTripOffline,
      clearQueuedOfflineActions,
      refreshOfflineVault,
      toast,
      showToast,
      clearToast,
    }),
    [
      route,
      navigate,
      user,
      authReady,
      authBusy,
      isAdmin,
      profile,
      signInWithGoogle,
      signUpWithGoogle,
      signOutUser,
      saveUserProfile,
      deleteAccountData,
      destinations,
      fsDestinationSlugs,
      upsertDestination,
      deleteDestination,
      businesses,
      createBusiness,
      updateBusiness,
      deleteBusiness,
      moderateBusiness,
      trips,
      activePlannerTrip,
      saveTrip,
      deleteTrip,
      savedSlugs,
      savedRecords,
      toggleSaveDestination,
      reviews,
      addReview,
      updateReview,
      deleteReview,
      replyToReview,
      moderateReview,
      reports,
      submitReport,
      moderateReport,
      auditLogs,
      logAdminAction,
      offlineDestinations,
      offlineTrips,
      queuedActions,
      saveDestinationOffline,
      removeDestinationOffline,
      saveTripOffline,
      removeTripOffline,
      clearQueuedOfflineActions,
      refreshOfflineVault,
      toast,
      showToast,
      clearToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
