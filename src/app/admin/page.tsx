import type { Metadata } from 'next';
import { AdminConsoleView } from '../../views/AdminConsoleView.tsx';

export const metadata: Metadata = {
  title: 'Admin Console',
  description: 'Moderation console for listings, manual Pro QR upgrade verification, field reports, reviews, and destinations.',
};

export default function AdminConsolePage() {
  return <AdminConsoleView />;
}
