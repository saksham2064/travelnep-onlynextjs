import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rules = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  firestore?: Record<string, unknown>;
};

test('firestore.rules defines default deny safety net and verified email helper', () => {
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.ok(!rules.includes('allow read, write: if true'), 'Must never have open read/write');
});

test('all 12 blueprint collections have explicit match blocks in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore ?? {});
  assert.equal(paths.length, 12, `Expected 12 Firestore collections, found ${paths.length}`);

  for (const collectionPath of paths) {
    const colName = collectionPath.replace(/^\/+/, '').split('/')[0];
    const pattern = new RegExp(`match\\s+/${colName}/\\{[a-zA-Z0-9_]+\\}`);
    assert.match(rules, pattern, `Missing match block for collection "${colName}"`);
  }
});

test('user_wallets enforces 50 welcome credits, 100 free cap, [1,3,5] deltas, and blocks owner delete', () => {
  assert.match(rules, /match\s+\/user_wallets\/\{/);
  assert.match(rules, /50/);
  assert.match(rules, /100/);
  assert.match(rules, /\[1,\s*3,\s*5\]/);

  const walletStart = rules.indexOf('match /user_wallets/');
  assert.ok(walletStart !== -1);
  const walletSection = rules.slice(walletStart, walletStart + 3500);
  assert.match(
    walletSection,
    /allow delete:\s*if\s*(false|(isValidId\([a-zA-Z0-9_]+\)\s*&&\s*)?isAdmin\(\));/
  );
  assert.ok(!/allow delete:.*isOwner/.test(walletSection), 'Owners must not be allowed to delete wallets');
});

test('auditLogs are immutable (no update or delete allowed)', () => {
  const idx = rules.indexOf('match /auditLogs/');
  assert.ok(idx !== -1, 'Missing auditLogs match block');
  const section = rules.slice(idx, idx + 800);
  assert.match(section, /allow update:\s*if\s*false;|allow update,\s*delete:\s*if\s*false;/);
  assert.match(section, /allow delete:\s*if\s*false;|allow update,\s*delete:\s*if\s*false;/);
});

test('pro_upgrade_requests restricts exact regional minor amounts (449 NPR / 1999 USD)', () => {
  assert.match(rules, /449/);
  assert.match(rules, /1999/);
  assert.match(rules, /qr_manual/);
});

test('entity validators use hasAll and hasOnly on incoming data', () => {
  const validatorMatches = rules.match(/function\s+isValid[A-Z][a-zA-Z0-9]*\(/g) ?? [];
  assert.ok(validatorMatches.length >= 10, `Expected >=10 entity validators, found ${validatorMatches.length}`);
  assert.ok((rules.match(/\.hasOnly\(/g) ?? []).length >= 10, 'Expected strict hasOnly allowlists');
  assert.ok((rules.match(/\.hasAll\(/g) ?? []).length >= 10, 'Expected strict hasAll required checks');
});

test('businesses allow owner deletion and destinations require admin role', () => {
  const businessStart = rules.indexOf('match /businesses/{businessId}');
  assert.ok(businessStart !== -1, 'Missing businesses match block');
  const businessSection = rules.slice(businessStart, businessStart + 2200);
  assert.match(businessSection, /allow delete:\s*if\s*isValidId\(businessId\)\s*&&\s*\(isOwner\(existing\(\)\.ownerId\)\s*\|\|\s*isAdmin\(\)\);/);

  const destStart = rules.indexOf('match /destinations/{destinationId}');
  assert.ok(destStart !== -1, 'Missing destinations match block');
  const destSection = rules.slice(destStart, destStart + 1500);
  assert.match(destSection, /allow delete:\s*if\s*isValidId\(destinationId\)\s*&&\s*isAdmin\(\);/);
});

test('isValidWallet strictly lists all 11 required wallet fields', () => {
  const requiredKeys = [
    'user_id', 'plan_tier', 'region_currency', 'free_credits_balance',
    'paid_credits_balance', 'credits_balance', 'last_daily_claim',
    'subscription_expires_at', 'payment_provider', 'createdAt', 'updatedAt'
  ];
  for (const k of requiredKeys) {
    assert.ok(rules.includes(`'${k}'`), `Expected isValidWallet to contain key '${k}'`);
  }
});

