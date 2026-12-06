import type { Metadata } from 'next';
import { OfflineView } from '../../views/OfflineView.tsx';

export const metadata: Metadata = {
  title: 'Offline Vault',
  description: 'Access cached Nepal destination guides, itineraries, emergency numbers, and trail checklists offline.',
};

export default function OfflinePage() {
  return <OfflineView />;
}
