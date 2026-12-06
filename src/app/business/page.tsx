import type { Metadata } from 'next';
import { BusinessPortalView } from '../../views/BusinessPortalView.tsx';

export const metadata: Metadata = {
  title: 'Business Partner Portal',
  description: 'Submit and manage verified Nepal tourism listings with Cloudinary photo uploads and review replies.',
};

export default function BusinessPortalPage() {
  return <BusinessPortalView />;
}
