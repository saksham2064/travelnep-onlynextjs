'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  computeDailyClaim,
  GUEST_DAILY_LIMIT,
  isSubscriptionActive,
  PRICING_TABLE,
  PRO_DURATION_DAYS,
  PRO_MONTHLY_CREDITS,
  WELCOME_CREDITS,
} from '../lib/billing.ts';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  timestampToMs,
} from '../lib/firebase.ts';
import { useApp } from './AppContext.tsx';
import type {
  BillingCurrency,
  BillingErrorPayload,
  CreditSyncMeta,
  CustomPrompt,
  ProUpgradeRequest,
  UpgradeModalTrigger,
  UserWallet,
} from '../types/index.ts';

interface WalletContextValue {
  wallet: UserWallet | null;
  walletLoading: boolean;
  isPro: boolean;
  billingCurrency: BillingCurrency;
  regionCaption: string;
  setBillingCurrency: (currency: BillingCurrency) => Promise<void>;
  guestRemaining: number;
  guestLimit: number;
  dailyClaimState: ReturnType<typeof computeDailyClaim> | null;
  claimDailyCredits: (silent?: boolean) => Promise<number>;
  creditNoticeBanner: string | null;
  dismissCreditNoticeBanner: () => void;

  upgradeRequests: ProUpgradeRequest[];
  adminUpgradeRequests: ProUpgradeRequest[];
  submitUpgradeRequest: (referenceCode: string, currency: BillingCurrency) => Promise<void>;
  resolveUpgradeRequest: (
    request: ProUpgradeRequest,
    decision: 'approved' | 'rejected',
    adminNote: string
  ) => Promise<void>;

  customPrompts: CustomPrompt[];
  createCustomPrompt: (data: {
    title: string;
    system_note: string;
    starter_text: string;
  }) => Promise<void>;
  deleteCustomPrompt: (id: string) => Promise<void>;

  upgradeModal: UpgradeModalTrigger | null;
  openUpgradeModal: (trigger?: UpgradeModalTrigger) => void;
  closeUpgradeModal: () => void;

  getAuthHeaders: (forceRefresh?: boolean) => Promise<Record<string, string>>;
  fetchAiWithAuthRetry: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  handleAiBillingError: (status: number, body: Partial<BillingErrorPayload>) => boolean;
  syncBillingMeta: (meta?: CreditSyncMeta | null) => void;
  requireProOrOpenModal: (featureName: string) => boolean;
  walletInitError: string | null;
  isInitializingWallet: boolean;
  retryWalletInit: () => Promise<boolean>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

function normalizeWallet(uid: string, raw: Record<string, unknown>): UserWallet {
  const free = Math.max(0, Math.min(100, Number(raw.free_credits_balance) || 0));
  const paid = Math.max(0, Number(raw.paid_credits_balance) || 0);
  return {
    user_id: String(raw.user_id || uid),
    plan_tier: raw.plan_tier === 'pro' ? 'pro' : 'free',
    region_currency: raw.region_currency === 'NPR' ? 'NPR' : 'USD',
    free_credits_balance: free,
    paid_credits_balance: paid,
    credits_balance: free + paid,
    last_daily_claim: timestampToMs(raw.last_daily_claim) ?? Date.now(),
    subscription_expires_at: timestampToMs(raw.subscription_expires_at),
    payment_provider: raw.payment_provider === 'qr_manual' ? 'qr_manual' : 'none',
    createdAt: timestampToMs(raw.createdAt) ?? undefined,
    updatedAt: timestampToMs(raw.updatedAt) ?? undefined,
  };
}

function normalizeUpgradeRequest(id: string, raw: Record<string, unknown>): ProUpgradeRequest {
  const currency: BillingCurrency = raw.region_currency === 'NPR' ? 'NPR' : 'USD';
  return {
    id,
    user_id: String(raw.user_id || ''),
    user_email: String(raw.user_email || ''),
    display_name: String(raw.display_name || 'Traveler'),
    region_currency: currency,
    amount_minor: currency === 'NPR' ? 449 : 1999,
    payment_method: 'qr_manual',
    reference_code: String(raw.reference_code || ''),
    status:
      raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending',
    admin_note: String(raw.admin_note || ''),
    createdAt: timestampToMs(raw.createdAt) ?? undefined,
    updatedAt: timestampToMs(raw.updatedAt) ?? undefined,
  };
}

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady, isAdmin, profile, logAdminAction, showToast } = useApp();

  const [wallet, setWallet] = useState<UserWallet | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [detectedCurrency, setDetectedCurrency] = useState<BillingCurrency>('USD');
  const [manualGuestCurrency, setManualGuestCurrency] = useState<BillingCurrency | null>(null);
  const [regionCaption, setRegionCaption] = useState(
    'Standard international pricing (switch to Nepal NPR anytime)'
  );
  const [guestRemaining, setGuestRemaining] = useState(GUEST_DAILY_LIMIT);
  const [guestLimit, setGuestLimit] = useState(GUEST_DAILY_LIMIT);
  const [creditNoticeBanner, setCreditNoticeBanner] = useState<string | null>(null);
  const [walletInitError, setWalletInitError] = useState<string | null>(null);
  const [isInitializingWallet, setIsInitializingWallet] = useState(false);

  const [upgradeRequests, setUpgradeRequests] = useState<ProUpgradeRequest[]>([]);
  const [adminUpgradeRequests, setAdminUpgradeRequests] = useState<ProUpgradeRequest[]>([]);
  const [customPrompts, setCustomPrompts] = useState<CustomPrompt[]>([]);
  const [upgradeModal, setUpgradeModal] = useState<UpgradeModalTrigger | null>(null);
  const [nowTick, setNowTick] = useState(0);

  const initAttemptedForUid = useRef<string | null>(null);
  const initInFlightForUid = useRef<string | null>(null);
  const autoClaimAttemptedForUid = useRef<string | null>(null);
  const prevWalletUidRef = useRef<string | null>(null);

  // Refresh countdown clock every 60s
  useEffect(() => {
    setNowTick(Date.now());
    const t = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Geo-region & guest remaining lookup
  useEffect(() => {
    const tz =
      typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || '' : '';
    const locale = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    const params = new URLSearchParams();
    if (tz) params.set('tz', tz);
    if (locale) params.set('locale', locale);
    if (profile?.visitorType) params.set('visitorType', profile.visitorType);
    if (profile?.country) params.set('country', profile.country);

    void fetch(`/api/v1/billing/region?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json) return;
        if (json.currency === 'NPR' || json.currency === 'USD') {
          setDetectedCurrency(json.currency);
        }
        if (typeof json.caption === 'string') setRegionCaption(json.caption);
        if (typeof json.guestRemaining === 'number') setGuestRemaining(json.guestRemaining);
        if (typeof json.guestLimit === 'number') setGuestLimit(json.guestLimit);
      })
      .catch(() => {});
  }, [profile?.visitorType, profile?.country]);

  const uid = user?.uid ?? null;
  const isVerifiedSignedIn = Boolean(user?.emailVerified);

  // Real-time wallet, upgrade requests, and Pro custom prompts
  useEffect(() => {
    if (prevWalletUidRef.current !== uid) {
      prevWalletUidRef.current = uid;
      setWallet(null);
      setUpgradeRequests([]);
      setCustomPrompts([]);
      setCreditNoticeBanner(null);
      setUpgradeModal(null);
      initAttemptedForUid.current = null;
      initInFlightForUid.current = null;
      autoClaimAttemptedForUid.current = null;
      setWalletInitError(null);
      setIsInitializingWallet(false);
    }

    if (!authReady || !uid || !isVerifiedSignedIn) {
      setWallet(null);
      setWalletLoading(false);
      setUpgradeRequests([]);
      setCustomPrompts([]);
      initAttemptedForUid.current = null;
      initInFlightForUid.current = null;
      autoClaimAttemptedForUid.current = null;
      setWalletInitError(null);
      setIsInitializingWallet(false);
      return;
    }

    setWalletLoading(true);
    const unsubWallet = onSnapshot(
      doc(db, 'user_wallets', uid),
      (snap) => {
        setWalletLoading(false);
        if (snap.exists()) {
          setWallet(normalizeWallet(uid, snap.data() as Record<string, unknown>));
          setWalletInitError(null);
          initAttemptedForUid.current = uid;
        } else {
          setWallet(null);
        }
      },
      (err) => {
        setWalletLoading(false);
        console.warn('Wallet listener notice:', err instanceof Error ? err.message : String(err));
        if (auth.currentUser) {
          setWalletInitError('Could not load your credit wallet right now. Retry to check again.');
        }
      }
    );

    const unsubReqs = onSnapshot(
      query(collection(db, 'pro_upgrade_requests'), where('user_id', '==', uid), limit(20)),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeUpgradeRequest(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        setUpgradeRequests(list);
      },
      (err) => {
        console.warn('Upgrade request listener notice:', err instanceof Error ? err.message : String(err));
      }
    );

    const unsubPrompts = onSnapshot(
      query(collection(db, 'custom_prompts'), where('owner_id', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const r = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            owner_id: String(r.owner_id || uid),
            title: String(r.title || ''),
            system_note: String(r.system_note || ''),
            starter_text: String(r.starter_text || ''),
            createdAt: timestampToMs(r.createdAt) ?? undefined,
            updatedAt: timestampToMs(r.updatedAt) ?? undefined,
          };
        });
        setCustomPrompts(list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
      },
      (err) => {
        console.warn('Custom prompts listener notice:', err instanceof Error ? err.message : String(err));
      }
    );

    return () => {
      unsubWallet();
      unsubReqs();
      unsubPrompts();
    };
  }, [authReady, uid, isVerifiedSignedIn]);

  // Admin listener for all Pro upgrade requests
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSignedIn || !isAdmin) {
      setAdminUpgradeRequests([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'pro_upgrade_requests'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeUpgradeRequest(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        setAdminUpgradeRequests(list);
      },
      (err) => {
        console.warn('Admin upgrade request listener notice:', err instanceof Error ? err.message : String(err));
      }
    );
    return unsub;
  }, [authReady, uid, isVerifiedSignedIn, isAdmin]);

  const performWalletInit = useCallback(
    async (isManual = false): Promise<boolean> => {
      if (!authReady || !user) return false;
      if (!user.emailVerified) {
        if (isManual) {
          showToast('Please verify your email address to activate your free AI credits.', 'warning');
        }
        return false;
      }
      const currentUid = user.uid;
      if (initInFlightForUid.current === currentUid) return false;

      initInFlightForUid.current = currentUid;
      setIsInitializingWallet(true);
      setWalletInitError(null);
      try {
        const ref = doc(db, 'user_wallets', currentUid);
        const created = await runTransaction(db, async (tx) => {
          const existing = await tx.get(ref);
          if (existing.exists()) {
            return false;
          }
          tx.set(ref, {
            user_id: currentUid,
            plan_tier: 'free',
            region_currency: detectedCurrency,
            free_credits_balance: WELCOME_CREDITS,
            paid_credits_balance: 0,
            credits_balance: WELCOME_CREDITS,
            last_daily_claim: serverTimestamp(),
            subscription_expires_at: null,
            payment_provider: 'none',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return true;
        });

        if (created) {
          setCreditNoticeBanner(
            `Welcome to Nepal Companion — +${WELCOME_CREDITS} free AI credits have been added to your wallet.`
          );
          if (isManual) {
            showToast(`+${WELCOME_CREDITS} free AI credits activated!`, 'success');
          }
        }
        initAttemptedForUid.current = currentUid;
        return true;
      } catch (err) {
        // Reset attempted UID so the user can retry after transient failures
        initAttemptedForUid.current = null;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('Wallet auto-init notice:', msg);
        setWalletInitError('Could not initialize your welcome credits. Retry to try again.');
        if (isManual) {
          showToast('Could not initialize wallet. Check your connection and retry.', 'error');
        }
        return false;
      } finally {
        if (initInFlightForUid.current === currentUid) {
          initInFlightForUid.current = null;
        }
        setIsInitializingWallet(false);
      }
    },
    [authReady, user, detectedCurrency, showToast]
  );

  const retryWalletInit = useCallback(async (): Promise<boolean> => {
    initAttemptedForUid.current = null;
    return performWalletInit(true);
  }, [performWalletInit]);

  // Auto-initialize 15 welcome credits once per verified user when wallet is missing.
  // If auto-init fails, walletInitError prevents a tight retry loop while allowing manual retryWalletInit().
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || walletLoading || wallet || walletInitError) return;
    if (initAttemptedForUid.current === user.uid || initInFlightForUid.current === user.uid) return;
    initAttemptedForUid.current = user.uid;
    void performWalletInit(false);
  }, [authReady, user, walletLoading, wallet, walletInitError, performWalletInit]);

  const dailyClaimState = useMemo(() => {
    if (!wallet) return null;
    return computeDailyClaim(wallet.free_credits_balance, wallet.last_daily_claim, nowTick);
  }, [wallet, nowTick]);

  const claimDailyCredits = useCallback(
    async (silent = false): Promise<number> => {
      if (!auth.currentUser || !wallet) return 0;
      const currentUid = auth.currentUser.uid;
      try {
        const ref = doc(db, 'user_wallets', currentUid);
        const result = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) {
            return { added: 0, nextFree: 0, reason: 'missing' as const };
          }
          const cur = normalizeWallet(currentUid, snap.data() as Record<string, unknown>);
          const check = computeDailyClaim(
            cur.free_credits_balance,
            cur.last_daily_claim,
            Date.now()
          );
          if (!check.eligible || check.added <= 0) {
            return { added: 0, nextFree: cur.free_credits_balance, reason: check.reason };
          }
          const nextTotal = check.nextFree + cur.paid_credits_balance;
          tx.update(ref, {
            free_credits_balance: check.nextFree,
            credits_balance: nextTotal,
            last_daily_claim: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return { added: check.added, nextFree: check.nextFree, reason: 'eligible' as const };
        });

        if (result.added <= 0) {
          if (!silent && result.reason !== 'missing') {
            showToast(
              result.reason === 'bucket_full'
                ? 'Your free daily bucket is already full (100/100 credits).'
                : 'Daily bonus is on its 24-hour cooldown.',
              'neutral'
            );
          }
          return 0;
        }

        setCreditNoticeBanner(
          `Daily login bonus claimed — +${result.added} free AI credits added (${result.nextFree}/100 free bucket).`
        );
        if (!silent) {
          showToast(`Claimed +${result.added} daily login credits.`, 'success');
        }
        return result.added;
      } catch (err) {
        console.warn('Daily claim notice:', err instanceof Error ? err.message : String(err));
        if (!silent) {
          showToast('Could not claim your daily bonus right now. Please try again.', 'error');
        }
        return 0;
      }
    },
    [wallet, showToast]
  );

  // Auto-claim daily +3 bonus once per session if eligible
  useEffect(() => {
    if (!uid || !wallet || !dailyClaimState?.eligible) return;
    if (autoClaimAttemptedForUid.current === uid) return;
    autoClaimAttemptedForUid.current = uid;
    void claimDailyCredits(true);
  }, [uid, wallet, dailyClaimState?.eligible, claimDailyCredits]);

  const isPro = useMemo(() => {
    if (isAdmin) return true;
    if (!wallet) return false;
    return isSubscriptionActive(wallet.plan_tier, wallet.subscription_expires_at, nowTick);
  }, [isAdmin, wallet, nowTick]);

  const billingCurrency: BillingCurrency =
    wallet?.region_currency ?? manualGuestCurrency ?? detectedCurrency;

  const setBillingCurrency = useCallback(
    async (currency: BillingCurrency) => {
      if (!auth.currentUser || !wallet) {
        setManualGuestCurrency(currency);
        return;
      }
      if (wallet.region_currency === currency) return;
      try {
        await updateDoc(doc(db, 'user_wallets', auth.currentUser.uid), {
          region_currency: currency,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Billing currency update notice:', err instanceof Error ? err.message : String(err));
        showToast('Could not update billing currency preference right now.', 'error');
      }
    },
    [showToast, wallet]
  );

  const submitUpgradeRequest = useCallback(
    async (referenceCode: string, currency: BillingCurrency) => {
      if (!auth.currentUser || !auth.currentUser.email) {
        showToast('Sign in with Google first to submit a QR payment reference.', 'warning');
        return;
      }
      const cleanRef = referenceCode.trim().slice(0, 120);
      if (cleanRef.length < 3) {
        showToast('Please enter a valid payment reference code (at least 3 characters).', 'warning');
        return;
      }
      const id = `proreq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const amountMinor = PRICING_TABLE[currency].amountMinor;
      try {
        await setDoc(doc(db, 'pro_upgrade_requests', id), {
          user_id: auth.currentUser.uid,
          user_email: auth.currentUser.email,
          display_name: (profile?.displayName || auth.currentUser.displayName || 'Traveler').slice(0, 120),
          region_currency: currency,
          amount_minor: amountMinor,
          payment_method: 'qr_manual',
          reference_code: cleanRef,
          status: 'pending',
          admin_note: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Payment reference submitted. An admin will verify and activate Pro.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `pro_upgrade_requests/${id}`);
      }
    },
    [profile?.displayName, showToast]
  );

  const resolveUpgradeRequest = useCallback(
    async (
      request: ProUpgradeRequest,
      decision: 'approved' | 'rejected',
      adminNote: string
    ) => {
      if (!auth.currentUser || !isAdmin) return;
      try {
        await updateDoc(doc(db, 'pro_upgrade_requests', request.id), {
          status: decision,
          admin_note: adminNote.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });

        if (decision === 'approved') {
          const wRef = doc(db, 'user_wallets', request.user_id);
          const wSnap = await getDoc(wRef);
          const now = Date.now();
          const addMs = PRO_DURATION_DAYS * 24 * 60 * 60 * 1000;

          if (wSnap.exists()) {
            const cur = normalizeWallet(request.user_id, wSnap.data() as Record<string, unknown>);
            const baseExpiry =
              cur.subscription_expires_at && cur.subscription_expires_at > now
                ? cur.subscription_expires_at
                : now;
            const nextExpiry = Timestamp.fromMillis(baseExpiry + addMs);
            const nextPaid = cur.paid_credits_balance + PRO_MONTHLY_CREDITS;
            await updateDoc(wRef, {
              plan_tier: 'pro',
              region_currency: request.region_currency,
              paid_credits_balance: nextPaid,
              credits_balance: cur.free_credits_balance + nextPaid,
              subscription_expires_at: nextExpiry,
              payment_provider: 'qr_manual',
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(wRef, {
              user_id: request.user_id,
              plan_tier: 'pro',
              region_currency: request.region_currency,
              free_credits_balance: WELCOME_CREDITS,
              paid_credits_balance: PRO_MONTHLY_CREDITS,
              credits_balance: WELCOME_CREDITS + PRO_MONTHLY_CREDITS,
              last_daily_claim: serverTimestamp(),
              subscription_expires_at: Timestamp.fromMillis(now + addMs),
              payment_provider: 'qr_manual',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        await logAdminAction(
          `pro_request_${decision}`,
          'pro_upgrade_requests',
          request.id,
          `${decision.toUpperCase()} Pro QR request ${request.reference_code} for ${request.user_email} (${PRICING_TABLE[request.region_currency].displayPrice})`
        );
        showToast(
          decision === 'approved'
            ? `Approved Pro (+${PRO_MONTHLY_CREDITS.toLocaleString('en-US')} credits, 30 days) for ${request.user_email}.`
            : `Rejected request ${request.reference_code}.`,
          decision === 'approved' ? 'success' : 'neutral'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `pro_upgrade_requests/${request.id}`);
      }
    },
    [isAdmin, logAdminAction, showToast]
  );

  const createCustomPrompt = useCallback(
    async (data: { title: string; system_note: string; starter_text: string }) => {
      if (!auth.currentUser) {
        setUpgradeModal({ reason: 'PRO_REQUIRED', feature: 'Saved Custom Personas' });
        return;
      }
      if (!isPro) {
        setUpgradeModal({ reason: 'PRO_REQUIRED', feature: 'Saved Custom Personas' });
        return;
      }
      const id = `prm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'custom_prompts', id), {
          owner_id: auth.currentUser.uid,
          title: data.title.trim().slice(0, 80),
          system_note: data.system_note.trim().slice(0, 600),
          starter_text: data.starter_text.trim().slice(0, 400),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Saved persona "${data.title.trim()}".`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `custom_prompts/${id}`);
      }
    },
    [isPro, showToast]
  );

  const deleteCustomPrompt = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'custom_prompts', id));
        showToast('Removed saved persona.', 'neutral');
      } catch (err) {
        console.warn('Delete custom prompt notice:', err instanceof Error ? err.message : String(err));
        showToast('Could not remove saved persona right now.', 'error');
      }
    },
    [showToast]
  );

  const openUpgradeModal = useCallback((trigger?: UpgradeModalTrigger) => {
    setUpgradeModal(trigger ?? { reason: 'manual' });
  }, []);

  const closeUpgradeModal = useCallback(() => setUpgradeModal(null), []);

  const getAuthHeaders = useCallback(async (forceRefresh = false): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken(forceRefresh);
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // fallback unauthenticated
      }
    }
    return headers;
  }, []);

  const fetchAiWithAuthRetry = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const mergeHeaders = (authHeaders: Record<string, string>): Headers => {
        const merged = new Headers(init.headers);
        for (const [k, v] of Object.entries(authHeaders)) {
          if (k.toLowerCase() === 'authorization') {
            merged.set('Authorization', v);
          } else if (!merged.has(k)) {
            merged.set(k, v);
          }
        }
        return merged;
      };

      const initialHeaders = await getAuthHeaders(false);
      const res = await fetch(input, { ...init, headers: mergeHeaders(initialHeaders) });
      if (res.status !== 401 || !auth.currentUser || init.signal?.aborted) {
        return res;
      }

      const refreshedHeaders = await getAuthHeaders(true);
      if (!refreshedHeaders.Authorization) {
        return res;
      }
      return fetch(input, { ...init, headers: mergeHeaders(refreshedHeaders) });
    },
    [getAuthHeaders]
  );

  const syncBillingMeta = useCallback((meta?: CreditSyncMeta | null) => {
    if (!meta) return;
    if (typeof meta.guestRemaining === 'number') {
      setGuestRemaining(Math.max(0, meta.guestRemaining));
    }
    if (
      typeof meta.freeRemaining === 'number' &&
      typeof meta.paidRemaining === 'number' &&
      typeof meta.creditsRemaining === 'number'
    ) {
      setWallet((prev) =>
        prev
          ? {
              ...prev,
              free_credits_balance: meta.freeRemaining!,
              paid_credits_balance: meta.paidRemaining!,
              credits_balance: meta.creditsRemaining!,
            }
          : prev
      );
    }
  }, []);

  const handleAiBillingError = useCallback(
    (status: number, body: Partial<BillingErrorPayload>): boolean => {
      if (typeof body.guestRemaining === 'number') {
        setGuestRemaining(Math.max(0, body.guestRemaining));
      }
      if (status === 402) {
        const code = body.code || 'INSUFFICIENT_CREDITS';
        if (code === 'GUEST_LIMIT_REACHED' || code === 'INSUFFICIENT_CREDITS' || code === 'PRO_REQUIRED') {
          setUpgradeModal({
            reason: code,
            required: body.required,
            available: body.available,
            feature: body.feature,
            message: body.error,
          });
          return true;
        }
      }
      if (status === 401 && body.code === 'AUTH_INVALID') {
        if (auth.currentUser) {
          void auth.currentUser.getIdToken(true).catch(() => {});
        }
        showToast(body.error || 'Please sign in again with Google.', 'warning');
        return true;
      }
      return false;
    },
    [showToast]
  );

  const requireProOrOpenModal = useCallback(
    (featureName: string): boolean => {
      if (isPro) return true;
      setUpgradeModal({
        reason: 'PRO_REQUIRED',
        feature: featureName,
        message: `${featureName} is included with Nepal Companion Pro.`,
      });
      return false;
    },
    [isPro]
  );

  const dismissCreditNoticeBanner = useCallback(() => setCreditNoticeBanner(null), []);

  const value = useMemo<WalletContextValue>(
    () => ({
      wallet,
      walletLoading,
      isPro,
      billingCurrency,
      regionCaption,
      setBillingCurrency,
      guestRemaining,
      guestLimit,
      dailyClaimState,
      claimDailyCredits,
      creditNoticeBanner,
      dismissCreditNoticeBanner,
      upgradeRequests,
      adminUpgradeRequests,
      submitUpgradeRequest,
      resolveUpgradeRequest,
      customPrompts,
      createCustomPrompt,
      deleteCustomPrompt,
      upgradeModal,
      openUpgradeModal,
      closeUpgradeModal,
      getAuthHeaders,
      fetchAiWithAuthRetry,
      handleAiBillingError,
      syncBillingMeta,
      requireProOrOpenModal,
      walletInitError,
      isInitializingWallet,
      retryWalletInit,
    }),
    [
      wallet,
      walletLoading,
      isPro,
      billingCurrency,
      regionCaption,
      setBillingCurrency,
      guestRemaining,
      guestLimit,
      dailyClaimState,
      claimDailyCredits,
      creditNoticeBanner,
      dismissCreditNoticeBanner,
      upgradeRequests,
      adminUpgradeRequests,
      submitUpgradeRequest,
      resolveUpgradeRequest,
      customPrompts,
      createCustomPrompt,
      deleteCustomPrompt,
      upgradeModal,
      openUpgradeModal,
      closeUpgradeModal,
      getAuthHeaders,
      fetchAiWithAuthRetry,
      handleAiBillingError,
      syncBillingMeta,
      requireProOrOpenModal,
      walletInitError,
      isInitializingWallet,
      retryWalletInit,
    ]
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
};

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider');
  return ctx;
}
