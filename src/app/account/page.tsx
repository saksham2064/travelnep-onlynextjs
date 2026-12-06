import type { Metadata } from 'next';
import { AccountView } from '../../views/AccountView.tsx';

export const metadata: Metadata = {
  title: 'Account & AI Credits',
  description: 'Manage your AI credit wallet, daily login bonus, Pro subscription, travel preferences, and bookmarks.',
};

export default function AccountPage() {
  return <AccountView />;
}
