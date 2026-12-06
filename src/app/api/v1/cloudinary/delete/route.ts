import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkGeneralRateLimit, parseJsonBody } from '../../../../../server/apiHelpers.ts';
import { deleteCloudinaryAsset } from '../../../../../server/cloudinaryService.ts';
import { isVerifiedAdmin, requireVerifiedBearerUser } from '../../../../../server/creditService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CloudinaryDeleteSchema = z.object({
  publicId: z.string().min(5).max(240),
});

export async function POST(req: Request) {
  const limited = checkGeneralRateLimit(req);
  if (limited) return limited;

  const user = await requireVerifiedBearerUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Verified Google sign-in is required.' }, { status: 401 });
  }

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = CloudinaryDeleteSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid publicId.' }, { status: 400 });
  }

  const admin = await isVerifiedAdmin(user);
  if (!admin && !parsed.data.publicId.startsWith('nepal-companion/businesses/')) {
    return NextResponse.json({ error: 'Not authorized to remove this asset.' }, { status: 403 });
  }

  try {
    const out = await deleteCloudinaryAsset(parsed.data.publicId);
    if (!out.ok && out.result === 'not_configured') {
      return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 503 });
    }
    return NextResponse.json(out);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Delete failed.' },
      { status: 400 }
    );
  }
}
