import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import manifest from '../src/app/manifest.ts';
import { SafeImage } from '../src/components/SafeImage.tsx';
import {
  LOCAL_PAYMENT_QR_URL,
  resolveInitialPaymentQrState,
} from '../src/components/UpgradeModal.tsx';
import { safeImageUrl } from '../src/data/nepalData.ts';
import { validateDestinationInput } from '../src/lib/destinationPersistence.ts';

function collectFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

test('branding consistency: public surfaces use Nepal Companion and omit outdated NepalGuide/react-example placeholders', () => {
  const metadata = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'metadata.json'), 'utf-8')
  ) as { name: string };
  assert.equal(metadata.name, 'Nepal Companion');

  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')
  ) as { name: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  assert.equal(pkg.name, 'nepal-companion');

  const layoutSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/layout.tsx'),
    'utf-8'
  );
  assert.match(layoutSrc, /const APP_TITLE = 'Nepal Companion'/);
  assert.match(layoutSrc, /applicationName:\s*'Nepal Companion'/);
  assert.match(layoutSrc, /title:\s*'Nepal Companion'/);

  const webManifest = manifest();
  assert.equal(webManifest.name, 'Nepal Companion');
  assert.equal(webManifest.short_name, 'Nepal Companion');

  for (const icon of webManifest.icons ?? []) {
    const rel = icon.src.replace(/^\//, '');
    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), 'public', rel)),
      `Manifest icon missing in public/: ${icon.src}`
    );
  }

  const srcFiles = collectFiles(path.resolve(process.cwd(), 'src')).filter((f) =>
    /\.(ts|tsx|js|jsx|css)$/.test(f)
  );
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    assert.equal(
      /NepalGuide|react-example/.test(content),
      false,
      `Outdated brand or template placeholder found in ${path.relative(process.cwd(), file)}`
    );
  }
});

test('safeImageUrl and image components reject unsafe protocols, quotes, credentials, and app/API routes', () => {
  const validImages = [
    '/images/sample-payment-qr.png',
    '/images/dest_pokhara_1796488629586.jpg',
    '/icon.svg',
    '/pwa-192x192.png',
    'https://res.cloudinary.com/demo/image/upload/v1/nepal-companion/destinations/rara.jpg',
    'https://example.org/photo.webp?width=800',
  ];
  for (const okUrl of validImages) {
    assert.equal(safeImageUrl(okUrl), okUrl, `Expected safeImageUrl to accept: ${okUrl}`);
  }

  const invalidImages = [
    undefined,
    null,
    '',
    '   ',
    'javascript:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.example/img.png',
    '/\\evil.example/img.png',
    '/images/',
    '/images/../secret.png',
    '/api/v1/account/delete',
    '/admin',
    '/explore?q=test',
    'https://user:pass@evil.example/img.png',
    'https://evil.example/img.png"onerror="alert(1)',
    'https://evil.example/<script>.png',
  ];
  for (const badUrl of invalidImages) {
    assert.equal(safeImageUrl(badUrl), null, `Expected safeImageUrl to reject: ${String(badUrl)}`);
  }

  const unsafeHtml = renderToStaticMarkup(
    React.createElement(SafeImage, {
      src: '/api/v1/account/delete',
      alt: 'Pokhara',
      label: 'Pokhara',
    })
  );
  assert.equal(/<img\b/.test(unsafeHtml), false);
  assert.match(unsafeHtml, /role="img"/);
  assert.match(unsafeHtml, /aria-label="Pokhara"/);

  const safeHtml = renderToStaticMarkup(
    React.createElement(SafeImage, {
      src: 'https://res.cloudinary.com/demo/image/upload/v1/pokhara.jpg',
      alt: 'Pokhara',
    })
  );
  assert.match(safeHtml, /<img\b/);
  assert.ok(safeHtml.includes('src="https://res.cloudinary.com/demo/image/upload/v1/pokhara.jpg"'));

  const qrFallback = resolveInitialPaymentQrState('/api/v1/health');
  assert.equal(qrFallback.activeSrc, LOCAL_PAYMENT_QR_URL);
  assert.equal(qrFallback.usedFallback, true);

  assert.ok(
    validateDestinationInput({
      slug: 'test-place',
      name: 'Test Place',
      province: 'Gandaki Province',
      region: 'Gandaki',
      category: 'Lakes',
      climate: 'Temperate',
      shortDescription: 'Calm alpine lake near Pokhara.',
      description: 'Calm alpine lake surrounded by forested ridges near Pokhara.',
      lat: 28.2,
      lng: 83.9,
      elevationM: 1200,
      imageUrl: '/api/v1/account/delete',
    })
  );
});

test('dependency cleanup and client/server isolation hygiene', () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')
  ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

  const removedPackages = [
    'vite',
    '@vitejs/plugin-react',
    '@tailwindcss/vite',
    'vite-plugin-pwa',
    'express',
    '@types/express',
    'motion',
    'autoprefixer',
    'esbuild',
  ];
  for (const name of removedPackages) {
    assert.equal(pkg.dependencies?.[name], undefined, `Unused dependency still present: ${name}`);
    assert.equal(
      pkg.devDependencies?.[name],
      undefined,
      `Unused devDependency still present: ${name}`
    );
  }

  const clientDirs = [
    'src/components',
    'src/views',
    'src/context',
    'src/hooks',
    'src/lib',
    'src/data',
  ];
  const secretEnvPattern =
    /process\.env\.(GEMINI_API_KEY|CLOUDINARY_API_KEY|CLOUDINARY_API_SECRET|FIREBASE_SERVICE_ACCOUNT|UPSTASH_REDIS_REST_TOKEN)/;
  for (const dir of clientDirs) {
    const absDir = path.resolve(process.cwd(), dir);
    for (const file of collectFiles(absDir).filter((f) => /\.(ts|tsx)$/.test(f))) {
      const content = fs.readFileSync(file, 'utf-8');
      assert.equal(
        /from\s+['"][^'"]*server\//.test(content),
        false,
        `Client-reachable file imports src/server/*: ${path.relative(process.cwd(), file)}`
      );
      assert.equal(
        secretEnvPattern.test(content),
        false,
        `Client-reachable file reads server secret env: ${path.relative(process.cwd(), file)}`
      );
    }
  }
});
