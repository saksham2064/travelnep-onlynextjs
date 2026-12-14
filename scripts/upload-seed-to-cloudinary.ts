/**
 * Upload local seed destination photography and the sample Pro payment QR
 * to Cloudinary. Requires NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
 * and CLOUDINARY_API_SECRET in your environment.
 *
 * Usage: npx tsx scripts/upload-seed-to-cloudinary.ts
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';

const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || process.env.VITE_CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

if (!cloudName || !apiKey || !apiSecret) {
  console.error('Missing Cloudinary environment variables. Configure NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
  process.exit(1);
}

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
  secure: true,
});

const ASSET_MAP: Array<{ localPath: string; publicId: string; folder: string }> = [
  { localPath: 'public/images/hero_himalayas_1796488628529.jpg', publicId: 'hero_himalayas', folder: 'nepal-companion/hero' },
  { localPath: 'public/images/dest_pokhara_1796488629586.jpg', publicId: 'pokhara-phewa-lake', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_kathmandu_1796488631857.jpg', publicId: 'kathmandu-bhaktapur-valley', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_everest_1796488631231.jpg', publicId: 'everest-khumbu-namche', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_chitwan_1796488633074.jpg', publicId: 'chitwan-national-park', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_mustang_1796488634698.jpg', publicId: 'mustang-valley', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_poon_hill_1796737813909.jpg', publicId: 'ghorepani-poon-hill', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_rara_lake_1796737815073.jpg', publicId: 'rara-lake-mugu', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_langtang_valley_1796737816544.jpg', publicId: 'langtang-valley', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_lumbini_garden_1796737817222.jpg', publicId: 'lumbini-sacred-garden', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_bandipur_town_1796737818605.jpg', publicId: 'bandipur-hilltop', folder: 'nepal-companion/destinations' },
  { localPath: 'public/images/dest_ilam_tea_1796737819051.jpg', publicId: 'ilam-tea-gardens', folder: 'nepal-companion/destinations' },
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
