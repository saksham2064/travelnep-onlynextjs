import type { Metadata } from 'next';
import { AssistantView } from '../../views/AssistantView.tsx';

export const metadata: Metadata = {
  title: 'AI Travel Assistant',
  description: 'Streaming Nepal travel advisor grounded in curated destinations with Cloud Gemini and zero-credit Local Ollama.',
};

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const sp = await searchParams;
  return <AssistantView initialPrompt={typeof sp.prompt === 'string' ? sp.prompt : undefined} />;
}
