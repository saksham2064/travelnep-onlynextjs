import { v2 as cloudinary } from 'cloudinary';

const ALLOWED_FOLDERS = new Set([
  'nepal-companion/businesses',
  'nepal-companion/destinations',
  'nepal-companion/billing',
]);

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
  const safeFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'nepal-companion/businesses';
  const timestamp = Math.floor(Date.now() / 1000);
  const allowedFormats = 'jpg,jpeg,png,webp';
  const context = `owner=${ownerUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const paramsToSign: Record<string, string | number> = {
    allowed_formats: allowedFormats,
    context,
    folder: safeFolder,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(paramsToSign, cfg.apiSecret);

  return {
    cloudName: cfg.cloudName,
    apiKey: cfg.apiKey,
    timestamp,
    signature,
    folder: safeFolder,
    allowedFormats,
    context,
    maxFileSizeBytes: 5 * 1024 * 1024,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`,
  };
}

export async function deleteCloudinaryAsset(publicId: string): Promise<{ ok: boolean; result?: string }> {
  const cfg = getCloudinaryConfig();
  if (!cfg.configured) {
    return { ok: false, result: 'not_configured' };
  }
  // Strictly restrict deletion inside nepal-companion/* namespace
  if (!/^nepal-companion\/(businesses|destinations|billing)\/[a-zA-Z0-9_\-/]{1,180}$/.test(publicId)) {
    throw new Error('Invalid Cloudinary public_id scope.');
  }
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  const res = (await cloudinary.uploader.destroy(publicId, { resource_type: 'image' })) as {
    result?: string;
  };
  return { ok: res.result === 'ok' || res.result === 'not found', result: res.result };
}
