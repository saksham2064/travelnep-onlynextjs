'use client';

import React, { Suspense, useEffect } from 'react';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { Layout } from './Layout.tsx';
import { AppProvider } from '../context/AppContext.tsx';
import { WalletProvider } from '../context/WalletContext.tsx';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    } else {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
  }, []);

  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
            Loading Nepal Companion…
          </div>
        }
      >
        <AppProvider>
          <WalletProvider>
            <Layout>{children}</Layout>
          </WalletProvider>
        </AppProvider>
      </Suspense>
    </ErrorBoundary>
  );
};
