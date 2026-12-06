'use client';

import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA.ts';
import { useApp } from '../context/AppContext.tsx';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { navigate } = useApp();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs"
    >
      <div className="max-w-[1240px] mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>You are offline. Cached guides and saved itineraries remain available in your Offline Vault.</span>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'offline' })}
          className="font-medium underline underline-offset-2 hover:text-amber-950 whitespace-nowrap shrink-0"
        >
          Open Vault
        </button>
      </div>
    </div>
  );
};
