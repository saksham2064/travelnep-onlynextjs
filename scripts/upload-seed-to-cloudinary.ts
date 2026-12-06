/**
 * Upload local seed destination photography and the sample Pro payment QR
 * to Cloudinary. Requires VITE_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
 * and CLOUDINARY_API_SECRET in your environment.
 *
 * Usage: npx tsx scripts/upload-seed-to-cloudinary.ts
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';

const cloudName = process.env.VITE_CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

if (!cloudName || !apiKey || !apiSecret) {
  console.error('Missing Cloudinary environment variables. Configure VITE_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
  process.exit(1);
}

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
  secure: true,
});

const ASSET_MAP: Array<{ localPath: string; publicId: string; folder: string }> = [
  { localPath: 'src/assets/images/hero_himalayas_1796488628529.jpg', publicId: 'hero_himalayas', folder: 'nepal-companion/hero' },
  { localPath: 'src/assets/images/dest_pokhara_1796488629586.jpg', publicId: 'pokhara-phewa-lake', folder: 'nepal-companion/destinations' },
  { localPath: 'src/assets/images/dest_kathmandu_1796488631857.jpg', publicId: 'kathmandu-bhaktapur-valley', folder: 'nepal-companion/destinations' },
  { localPath: 'src/assets/images/dest_everest_1796488631231.jpg', publicId: 'everest-khumbu-namche', folder: 'nepal-companion/destinations' },
  { localPath: 'src/assets/images/dest_chitwan_1796488633074.jpg', publicId: 'chitwan-national-park', folder: 'nepal-companion/destinations' },
  { localPath: 'src/assets/images/dest_mustang_1796488634698.jpg', publicId: 'mustang-valley', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/sample-payment-qr.png', publicId: 'sample-payment-qr', folder: 'nepal-companion/billing' },
];

async function run() {
  const results: Record<string, { url: string; publicId: string }> = {};
  for (const item of ASSET_MAP) {
    const abs = path.resolve(process.cwd(), item.localPath);
    if (!fs.existsSync(abs)) {
      console.warn(`Skipping missing file: ${item.localPath}`);
      continue;
    }
    const uploaded = await cloudinary.uploader.upload(abs, {
      folder: item.folder,
      public_id: item.publicId,
      overwrite: true,
      resource_type: 'image',
    });
    results[item.publicId] = { url: uploaded.secure_url, publicId: uploaded.public_id };
    console.log(`Uploaded ${item.publicId} -> ${uploaded.secure_url}`);
  }
  console.log('\nUpload summary JSON:\n', JSON.stringify(results, null, 2));
}

run().catch((err) => {
  console.error('Upload failed:', err);
  process.exit(1);
});
