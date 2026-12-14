import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkMediaRateLimit,
  checkUserMediaRateLimit,
  parseJsonBody,
} from '../../../../../server/apiHelpers.ts';
import { createSignedUploadParams } from '../../../../../server/cloudinaryService.ts';
import { isVerifiedAdmin, requireVerifiedBearerUser } from '../../../../../server/creditService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CloudinarySignSchema = z.object({
  folder: z
    .enum([
      'nepal-companion/businesses',
      'nepal-companion/destinations',
      'nepal-companion/stories',
      'nepal-companion/billing',
    ])
    .default('nepal-companion/businesses'),
});

export async function POST(req: Request) {
  const limited = await checkMediaRateLimit(req);
  if (limited) return limited;

  const user = await requireVerifiedBearerUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'Verified Google sign-in is required to upload images.' },
      { status: 401 }
    );
  }

  const userLimited = await checkUserMediaRateLimit(user.uid);
  if (userLimited) return userLimited;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = CloudinarySignSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Cloudinary upload folder.' }, { status: 400 });
  }

  if (
    parsed.data.folder === 'nepal-companion/destinations' ||
    parsed.data.folder === 'nepal-companion/stories' ||
    parsed.data.folder === 'nepal-companion/billing'
  ) {
    const admin = await isVerifiedAdmin(user);
    if (!admin) {
      return NextResponse.json({ error: 'Only admins may upload to this folder.' }, { status: 403 });
    }
  }

  const signed = createSignedUploadParams(parsed.data.folder, user.uid);
  if (!signed) {
    return NextResponse.json(
      {
        error: 'Image uploads are temporarily unavailable.',
        code: 'CLOUDINARY_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  return NextResponse.json(signed);
}
