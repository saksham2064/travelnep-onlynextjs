import { v2 as cloudinary } from 'cloudinary';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkMediaRateLimit, checkUserMediaRateLimit, parseJsonBody } from './apiHelpers.ts';
import {
  isVerifiedAdmin,
  requireVerifiedBearerUser,
  userOwnsBusinessImageInFirestore,
  type VerifiedFirebaseUser,
} from './creditService.ts';

const ALLOWED_FOLDERS = new Set([
  'nepal-companion/businesses',
  'nepal-companion/destinations',
  'nepal-companion/stories',
  'nepal-companion/billing',
]);

export type CloudinaryAppFolder = 'businesses' | 'destinations' | 'stories' | 'billing';

export type ParsedCloudinaryPublicId =
  | {
      ok: true;
      publicId: string;
      inAppNamespace: boolean;
      folder: CloudinaryAppFolder | null;
    }
  | {
      ok: false;
      reason: string;
    };

export interface CloudinaryAssetMetadata {
  exists: boolean;
  ownerUid: string | null;
}

export interface CloudinaryDeleteDeps {
  checkRateLimit: (req: Request) => Promise<NextResponse | null> | NextResponse | null;
  checkUserRateLimit?: (uid: string) => Promise<NextResponse | null> | NextResponse | null;
  requireUser: (req: Request) => Promise<VerifiedFirebaseUser | null>;
  isAdmin: (user: VerifiedFirebaseUser) => Promise<boolean>;
  getConfig: typeof getCloudinaryConfig;
  getAssetMetadata: (publicId: string) => Promise<CloudinaryAssetMetadata>;
  ownsBusinessImage: (user: VerifiedFirebaseUser, publicId: string) => Promise<boolean>;
  destroyAsset: (publicId: string) => Promise<{ ok: boolean; result?: string }>;
}

const VALID_UID_RE = /^[a-zA-Z0-9_-]{3,128}$/;
const VALID_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,120}$/;

function sanitizeOwnerUid(ownerUid: string): string | null {
  const trimmed = ownerUid.trim();
  return VALID_UID_RE.test(trimmed) ? trimmed : null;
}

export function parseCloudinaryPublicId(raw: unknown): ParsedCloudinaryPublicId {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'publicId must be a string.' };
  }
  if (raw !== raw.trim()) {
    return { ok: false, reason: 'publicId must not include leading or trailing whitespace.' };
  }
  if (raw.length < 5 || raw.length > 240) {
    return { ok: false, reason: 'publicId length is invalid.' };
  }
  if (/[\s\\?#%:@\x00-\x1f\x7f]/.test(raw)) {
    return { ok: false, reason: 'publicId contains invalid characters.' };
  }
  if (raw.startsWith('/') || raw.endsWith('/') || raw.includes('//') || raw.includes('..')) {
    return { ok: false, reason: 'publicId contains invalid path segments.' };
  }

  const segments = raw.split('/');
  if (segments.length < 2) {
    return { ok: false, reason: 'publicId must include folder and asset segments.' };
  }
  for (const seg of segments) {
    if (!VALID_SEGMENT_RE.test(seg)) {
      return { ok: false, reason: 'publicId contains an invalid segment.' };
    }
  }

  if (segments[0] === 'nepal-companion') {
    if (segments.length < 3) {
      return { ok: false, reason: 'publicId is missing an asset identifier.' };
    }
    if (
      segments[1] === 'businesses' ||
      segments[1] === 'destinations' ||
      segments[1] === 'stories' ||
      segments[1] === 'billing'
    ) {
      return {
        ok: true,
        publicId: raw,
        inAppNamespace: true,
        folder: segments[1],
      };
    }
    return {
      ok: true,
      publicId: raw,
      inAppNamespace: false,
      folder: null,
    };
  }

  return {
    ok: true,
    publicId: raw,
    inAppNamespace: false,
    folder: null,
  };
}

export function getCloudinaryConfig() {
  const cloudName = (
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    process.env.VITE_CLOUDINARY_CLOUD_NAME ||
    ''
  ).trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  return {
    cloudName,
    apiKey,
    apiSecret,
    configured: Boolean(cloudName && apiKey && apiSecret),
  };
}

export function createSignedUploadParams(folder: string, ownerUid: string) {
  const cfg = getCloudinaryConfig();
  if (!cfg.configured) {
    return null;
  }
  const safeOwnerUid = sanitizeOwnerUid(ownerUid);
  if (!safeOwnerUid) {
    return null;
  }
  const baseFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'nepal-companion/businesses';
  const targetFolder =
    baseFolder === 'nepal-companion/businesses'
      ? `nepal-companion/businesses/${safeOwnerUid}`
      : baseFolder;
  const timestamp = Math.floor(Date.now() / 1000);
  const allowedFormats = 'jpg,jpeg,png,webp';
  const context = `owner=${safeOwnerUid}`;

  const paramsToSign: Record<string, string | number> = {
    allowed_formats: allowedFormats,
    context,
    folder: targetFolder,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(paramsToSign, cfg.apiSecret);

  return {
    cloudName: cfg.cloudName,
    apiKey: cfg.apiKey,
    timestamp,
    signature,
    folder: targetFolder,
    allowedFormats,
    context,
    maxFileSizeBytes: 5 * 1024 * 1024,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`,
  };
}

function configureCloudinaryClient(cfg: ReturnType<typeof getCloudinaryConfig>) {
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
}

export async function getCloudinaryAssetMetadata(
  publicId: string
): Promise<CloudinaryAssetMetadata> {
  const parsed = parseCloudinaryPublicId(publicId);
  if (!parsed.ok || !parsed.inAppNamespace) {
    throw new Error('Invalid Cloudinary public_id scope.');
  }
  const cfg = getCloudinaryConfig();
  if (!cfg.configured) {
    throw new Error('Cloudinary is not configured.');
  }
  configureCloudinaryClient(cfg);
  try {
    const res = (await cloudinary.api.resource(parsed.publicId, {
      resource_type: 'image',
      context: true,
    })) as { context?: { custom?: Record<string, unknown> } };
    const rawOwner = res?.context?.custom?.owner;
    const ownerUid = typeof rawOwner === 'string' && rawOwner.trim() ? rawOwner.trim() : null;
    return { exists: true, ownerUid };
  } catch (err) {
    const errObj = err as { http_code?: number; error?: { http_code?: number } };
    const status = errObj?.http_code ?? errObj?.error?.http_code;
    if (status === 404) {
      return { exists: false, ownerUid: null };
    }
    throw err;
  }
}

export async function deleteCloudinaryAsset(
  publicId: string
): Promise<{ ok: boolean; result?: string }> {
  const parsed = parseCloudinaryPublicId(publicId);
  if (!parsed.ok || !parsed.inAppNamespace) {
    throw new Error('Invalid Cloudinary public_id scope.');
  }
  const cfg = getCloudinaryConfig();
  if (!cfg.configured) {
    return { ok: false, result: 'not_configured' };
  }
  configureCloudinaryClient(cfg);
  const res = (await cloudinary.uploader.destroy(parsed.publicId, { resource_type: 'image' })) as {
    result?: string;
  };
  return { ok: res.result === 'ok' || res.result === 'not found', result: res.result };
}

export async function listUserBusinessCloudinaryPublicIds(ownerUid: string): Promise<string[]> {
  const safeUid = sanitizeOwnerUid(ownerUid);
  if (!safeUid) {
    throw new Error('Invalid owner UID for Cloudinary asset listing.');
  }
  const cfg = getCloudinaryConfig();
  if (!cfg.configured) {
    return [];
  }
  configureCloudinaryClient(cfg);

  const prefix = `nepal-companion/businesses/${safeUid}/`;
  const found: string[] = [];
  let nextCursor: string | undefined;

  for (let page = 0; page < 20; page++) {
    const res = (await cloudinary.api.resources({
      type: 'upload',
      resource_type: 'image',
      prefix,
      max_results: 500,
      context: true,
      ...(nextCursor ? { next_cursor: nextCursor } : {}),
    })) as {
      resources?: Array<{ public_id?: string; context?: { custom?: Record<string, unknown> } }>;
      next_cursor?: string;
    };

    const items = Array.isArray(res.resources) ? res.resources : [];
    for (const item of items) {
      const pid = typeof item.public_id === 'string' ? item.public_id.trim() : '';
      if (!pid || !pid.startsWith(prefix)) continue;
      const parsed = parseCloudinaryPublicId(pid);
      if (!parsed.ok || !parsed.inAppNamespace || parsed.folder !== 'businesses') continue;
      const ctxOwner = item.context?.custom?.owner;
      if (typeof ctxOwner === 'string' && ctxOwner.trim() && ctxOwner.trim() !== safeUid) {
        continue;
      }
      found.push(parsed.publicId);
    }

    if (!res.next_cursor) break;
    nextCursor = res.next_cursor;
  }

  return Array.from(new Set(found));
}

const CloudinaryDeleteBodySchema = z.object({
  publicId: z.string(),
});

const defaultDeleteDeps: CloudinaryDeleteDeps = {
  checkRateLimit: checkMediaRateLimit,
  checkUserRateLimit: checkUserMediaRateLimit,
  requireUser: requireVerifiedBearerUser,
  isAdmin: isVerifiedAdmin,
  getConfig: getCloudinaryConfig,
  getAssetMetadata: getCloudinaryAssetMetadata,
  ownsBusinessImage: (user, publicId) => userOwnsBusinessImageInFirestore(user, publicId),
  destroyAsset: deleteCloudinaryAsset,
};

export async function handleCloudinaryDeleteRequest(
  req: Request,
  overrides: Partial<CloudinaryDeleteDeps> = {}
): Promise<NextResponse> {
  const deps: CloudinaryDeleteDeps = { ...defaultDeleteDeps, ...overrides };

  const limited = await deps.checkRateLimit(req);
  if (limited) return limited;

  const user = await deps.requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Verified Google sign-in is required.' }, { status: 401 });
  }

  const userRateLimiter =
    overrides.checkUserRateLimit ??
    (overrides.checkRateLimit ? null : deps.checkUserRateLimit);
  if (userRateLimiter) {
    const userLimited = await userRateLimiter(user.uid);
    if (userLimited) return userLimited;
  }

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const bodyParsed = CloudinaryDeleteBodySchema.safeParse(body.data);
  if (!bodyParsed.success) {
    return NextResponse.json({ error: 'Invalid publicId.' }, { status: 400 });
  }

  const idParsed = parseCloudinaryPublicId(bodyParsed.data.publicId);
  if (!idParsed.ok) {
    return NextResponse.json({ error: 'Invalid publicId.' }, { status: 400 });
  }

  if (!idParsed.inAppNamespace || !idParsed.folder) {
    return NextResponse.json({ error: 'Not authorized to remove this asset.' }, { status: 403 });
  }

  const admin = await deps.isAdmin(user);

  if (!admin) {
    if (idParsed.folder !== 'businesses') {
      return NextResponse.json({ error: 'Not authorized to remove this asset.' }, { status: 403 });
    }

    if (!deps.getConfig().configured) {
      return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 503 });
    }

    let meta: CloudinaryAssetMetadata;
    try {
      meta = await deps.getAssetMetadata(idParsed.publicId);
    } catch {
      return NextResponse.json(
        { error: 'Unable to verify asset ownership right now. Please try again.' },
        { status: 503 }
      );
    }

    if (meta.exists && meta.ownerUid) {
      if (meta.ownerUid !== user.uid) {
        return NextResponse.json({ error: 'Not authorized to remove this asset.' }, { status: 403 });
      }
    } else {
      let ownsInFirestore = false;
      try {
        ownsInFirestore = await deps.ownsBusinessImage(user, idParsed.publicId);
      } catch {
        return NextResponse.json(
          { error: 'Unable to verify asset ownership right now. Please try again.' },
          { status: 503 }
        );
      }
      if (!ownsInFirestore) {
        return NextResponse.json({ error: 'Not authorized to remove this asset.' }, { status: 403 });
      }
    }
  } else if (!deps.getConfig().configured) {
    return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 503 });
  }

  try {
    const out = await deps.destroyAsset(idParsed.publicId);
    if (!out.ok && out.result === 'not_configured') {
      return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 503 });
    }
    return NextResponse.json(out);
  } catch {
    return NextResponse.json(
      { error: 'Unable to delete image. Please try again.' },
      { status: 400 }
    );
  }
}
