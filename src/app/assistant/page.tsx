import type { Metadata } from 'next';
import { AssistantView } from '../../views/AssistantView.tsx';

export const metadata: Metadata = {
  title: 'Travel Assistance',
  description: 'AI-powered Nepal travel assistance grounded in curated destinations.',
};

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const sp = await searchParams;
  return <AssistantView initialPrompt={typeof sp.prompt === 'string' ? sp.prompt : undefined} />;
}
