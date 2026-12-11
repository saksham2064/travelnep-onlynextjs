'use client';

import React, { useEffect } from 'react';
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
      <AppProvider>
        <WalletProvider>
          <Layout>{children}</Layout>
        </WalletProvider>
      </AppProvider>
    </ErrorBoundary>
  );
};
