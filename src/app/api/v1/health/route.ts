import { NextResponse } from 'next/server';
import { getCloudinaryConfig } from '../../../../server/cloudinaryService.ts';
import { isGeminiConfigured, PRIMARY_GEMINI_MODEL } from '../../../../server/geminiService.ts';
import { checkGeneralRateLimit } from '../../../../server/apiHelpers.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = checkGeneralRateLimit(req);
  if (limited) return limited;

  const cld = getCloudinaryConfig();

  return NextResponse.json({
    status: 'ok',
    service: 'nepal-companion-nextjs-api',
    framework: 'next-app-router',
    version: '1.0.0',
    aiProvider: 'gemini',
    geminiConfigured: isGeminiConfigured(),
    primaryCloudModel: PRIMARY_GEMINI_MODEL,
    cloudinaryConfigured: cld.configured,
    timestamp: new Date().toISOString(),
  });
}
