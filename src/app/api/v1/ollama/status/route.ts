import { NextResponse } from 'next/server';
import { checkGeneralRateLimit } from '../../../../../server/apiHelpers.ts';
import { probeOllamaStatus } from '../../../../../server/ollamaService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = checkGeneralRateLimit(req);
  if (limited) return limited;

  const status = await probeOllamaStatus();
  return NextResponse.json(status);
}
