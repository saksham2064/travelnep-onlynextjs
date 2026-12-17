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

test('all 17 blueprint collections and subcollections have explicit match blocks in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore ?? {});
  assert.equal(paths.length, 17, `Expected 17 Firestore paths, found ${paths.length}`);

  for (const collectionPath of paths) {
    const segments = collectionPath.replace(/^\/+/, '').split('/');
    const leafCollection = segments.length >= 3 ? segments[2] : segments[0];
    const pattern = new RegExp(`match\\s+/${leafCollection}/\\{[a-zA-Z0-9_]+\\}`);
    assert.match(rules, pattern, `Missing match block for collection "${leafCollection}"`);
  }
});

test('user_wallets enforces 15 welcome credits, +3 daily bonus, 100 free cap, [1,3,5] deltas, and blocks owner delete', () => {
  assert.match(rules, /match\s+\/user_wallets\/\{/);
  assert.match(rules, /free_credits_balance\s*==\s*15/);
  assert.match(rules, /credits_balance\s*==\s*15/);
  assert.match(rules, /existing\(\)\.free_credits_balance\s*\+\s*3/);
  assert.match(rules, /100/);
  assert.match(rules, /\[1,\s*3,\s*5\]/);

  const walletStart = rules.indexOf('match /user_wallets/');
  assert.ok(walletStart !== -1);
  const resStart = rules.indexOf('match /reservations/{reservationId}', walletStart);
  assert.ok(resStart !== -1);
  const walletSection = rules.slice(walletStart, resStart);
  assert.match(
    walletSection,
    /allow delete:\s*if\s*(false|(isValidId\([a-zA-Z0-9_]+\)\s*&&\s*)?isAdmin\(\));/
  );
  assert.ok(!/allow delete:.*isOwner/.test(walletSection), 'Owners must not be allowed to delete wallets');
});

test('reservations subcollection enforces upfront atomic deduction, terminal status transitions, and blocks owner delete', () => {
  const resStart = rules.indexOf('match /reservations/{reservationId}');
  assert.ok(resStart !== -1, 'Missing reservations subcollection match block');
  const proStart = rules.indexOf('match /pro_upgrade_requests/{requestId}', resStart);
  assert.ok(proStart !== -1);
  const resSection = rules.slice(resStart, proStart);

  assert.match(resSection, /incoming\(\)\.status\s*==\s*'reserved'/);
  assert.match(resSection, /existing\(\)\.status\s*==\s*'reserved'/);
  assert.match(resSection, /getAfter\(/);
  assert.match(resSection, /allow delete:\s*if\s*isValidId\(userId\)\s*&&\s*isValidId\(reservationId\)\s*&&\s*isAdmin\(\);/);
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
  assert.ok(validatorMatches.length >= 11, `Expected >=11 entity validators, found ${validatorMatches.length}`);
  assert.ok((rules.match(/\.hasOnly\(/g) ?? []).length >= 11, 'Expected strict hasOnly allowlists');
  assert.ok((rules.match(/\.hasAll\(/g) ?? []).length >= 11, 'Expected strict hasAll required checks');
});

test('businesses allow owner deletion and destinations require admin role', () => {
  const businessStart = rules.indexOf('match /businesses/{businessId}');
  assert.ok(businessStart !== -1, 'Missing businesses match block');
  const businessSection = rules.slice(businessStart, businessStart + 2200);
  assert.match(businessSection, /allow delete:\s*if\s*isValidId\(businessId\)\s*&&\s*\(isOwner\(existing\(\)\.ownerId\)\s*\|\|\s*isAdmin\(\)\);/);

  const destStart = rules.indexOf('match /destinations/{destinationId}');
  assert.ok(destStart !== -1, 'Missing destinations match block');
  const destEnd = rules.indexOf('match /businesses/{businessId}', destStart);
  const destSection = rules.slice(destStart, destEnd);
  assert.match(
    destSection,
    /allow get:\s*if\s*isValidId\(destinationId\)\s*&&\s*\(\s*existing\(\)\.budgetTier\s+in\s+\['budget',\s*'mid-range',\s*'luxury'\]\s*\|\|\s*isAdmin\(\)\s*\);/
  );
  assert.match(
    destSection,
    /allow list:\s*if\s*isAdmin\(\)\s*\|\|\s*\(\s*resource\.data\.budgetTier\s+in\s+\['budget',\s*'mid-range',\s*'luxury'\]\s*&&\s*request\.query\.limit\s*!=\s*null\s*&&\s*request\.query\.limit\s*<=\s*200\s*\);/
  );
  assert.ok(
    !destSection.includes('<= 250'),
    'Must not retain permissive query-size-only <= 250 list rule'
  );
  assert.match(destSection, /allow create:\s*if\s*isValidId\(destinationId\)[\s\S]*isAdmin\(\)/);
  assert.match(destSection, /allow update:\s*if\s*isValidId\(destinationId\)[\s\S]*isAdmin\(\)/);
  assert.match(destSection, /allow delete:\s*if\s*isValidId\(destinationId\)\s*&&\s*isAdmin\(\);/);
});

test('destination client and server queries provably satisfy the Firestore destinations list policy and private collections stay isolated', () => {
  const appContextSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
  const liveCatalogSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/server/liveCatalogService.ts'), 'utf-8');

  assert.match(
    appContextSrc,
    /collection\(db,\s*'destinations'\),\s*where\('budgetTier',\s*'in',\s*\['budget',\s*'mid-range',\s*'luxury'\]\),\s*limit\(200\)/
  );
  assert.match(
    liveCatalogSrc,
    /collectionId:\s*'destinations'[\s\S]*fieldPath:\s*'budgetTier'[\s\S]*op:\s*'IN'[\s\S]*limit:\s*200/
  );

  // Confirm private collections do not allow public reads
  const usersSection = rules.slice(rules.indexOf('match /users/{userId}'), rules.indexOf('match /destinations/'));
  assert.match(usersSection, /allow get:\s*if\s*isValidId\(userId\)\s*&&\s*\(isOwner\(userId\)\s*\|\|\s*isAdmin\(\)\);/);
  assert.match(usersSection, /allow list:\s*if\s*isAdmin\(\);/);

  const adminsStart = rules.indexOf('match /admins/{adminId}');
  assert.ok(adminsStart !== -1, 'Missing admins match block');
  const adminsSection = rules.slice(adminsStart, rules.indexOf('match /users/{userId}', adminsStart));
  assert.match(adminsSection, /allow list:\s*if\s*isAdmin\(\);/);
  assert.match(adminsSection, /allow update:\s*if\s*false;/);
  assert.match(adminsSection, /allow delete:\s*if\s*isValidId\(adminId\)\s*&&\s*isAdmin\(\);/);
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

test('array validators check every element up to max capacity rather than only element [0]', () => {
  const strListStart = rules.indexOf('function isValidStringList(');
  const slugAtStart = rules.indexOf('function isValidSlugAt(', strListStart);
  const strListSection = rules.slice(strListStart, slugAtStart);
  for (let i = 0; i < 20; i++) {
    assert.ok(
      strListSection.includes(`isValidStringAt(val, ${i},`),
      `isValidStringList missing check for index ${i}`
    );
  }

  const slugListStart = rules.indexOf('function isValidSlugList(');
  const coordStart = rules.indexOf('function isValidNepalCoord(', slugListStart);
  const slugListSection = rules.slice(slugListStart, coordStart);
  for (let i = 0; i < 20; i++) {
    assert.ok(
      slugListSection.includes(`isValidSlugAt(val, ${i})`),
      `isValidSlugList missing check for index ${i}`
    );
  }

  const tripStart = rules.indexOf('function isValidTrip(');
  const tripEnd = rules.indexOf('function isValidSavedDestination(', tripStart);
  const tripSection = rules.slice(tripStart, tripEnd);
  for (let i = 0; i < 30; i++) {
    assert.ok(
      tripSection.includes(`isValidTripDayAt(data.days, ${i})`),
      `isValidTrip missing day validator for index ${i}`
    );
  }
  assert.match(rules, /function\s+isValidTripDay\(/);
  assert.match(rules, /function\s+isValidTripActivity\(/);
});

test('Action C and Action D enforce unidirectional atomic reservation & refund coupling without circular getAfter()', () => {
  const walletStart = rules.indexOf('match /user_wallets/{userId}');
  const resStart = rules.indexOf('match /reservations/{reservationId}', walletStart);
  const proStart = rules.indexOf('match /pro_upgrade_requests/{requestId}', resStart);
  const walletSection = rules.slice(walletStart, resStart);
  const resSection = rules.slice(resStart, proStart);

  // Action C must NOT call getAfter(reservations) (prevents circular getAfter deadlock with reservations create)
  const actionCStart = walletSection.indexOf('// Action C:');
  const actionDStart = walletSection.indexOf('// Action D:');
  const actionCSection = walletSection.slice(actionCStart, actionDStart);
  assert.match(actionCSection, /!exists\(\/databases\/\$\(database\)\/documents\/user_wallets\/\$\(userId\)\/reservations\/\$\(incoming\(\)\.last_tx_id\)\)/);
  assert.ok(!actionCSection.includes('getAfter('), 'Action C must not call getAfter() to avoid circular batch evaluation');

  // Reservations create enforces atomic wallet deduction via matchesAtomicReserveWalletUpdate + getAfter(user_wallets)
  assert.match(rules, /function\s+matchesAtomicReserveWalletUpdate\(/);
  assert.match(resSection, /matchesAtomicReserveWalletUpdate\(/);
  assert.match(resSection, /get\(\/databases\/\$\(database\)\/documents\/user_wallets\/\$\(userId\)\)\.data/);
  assert.match(resSection, /getAfter\(\/databases\/\$\(database\)\/documents\/user_wallets\/\$\(userId\)\)\.data/);

  // Action D requires reserved -> refunded transition via matchesAtomicRefundWalletUpdate + getAfter(reservations)
  assert.match(rules, /function\s+matchesAtomicRefundWalletUpdate\(/);
  assert.match(rules, /resBefore\.user_id\s*==\s*request\.auth\.uid/);
  assert.match(rules, /resBefore\.status\s*==\s*'reserved'/);
  assert.match(rules, /resAfter\.status\s*==\s*'refunded'/);
  assert.match(rules, /resAfter\.updatedAt\s*==\s*request\.time/);
  assert.match(walletSection, /matchesAtomicRefundWalletUpdate\(/);

  // Reservations update must NOT call getAfter(user_wallets) (prevents circular getAfter deadlock with Action D)
  const resUpdateStart = resSection.indexOf('allow update:');
  const resUpdateSection = resSection.slice(resUpdateStart);
  assert.match(resUpdateSection, /existing\(\)\.status\s*==\s*'reserved'/);
  assert.match(resUpdateSection, /incoming\(\)\.status\s+in\s+\['settled',\s*'refunded'\]/);
  assert.ok(!resUpdateSection.includes('getAfter('), 'Reservations update must not call getAfter() to avoid circular batch evaluation');
});

test('URL validation, admin case-normalization, and anti-escalation constraints are enforced in rules', () => {
  assert.match(rules, /function\s+isValidHttpUrl\(/);
  assert.match(rules, /function\s+isValidImageUrl\(/);
  assert.match(rules, /isValidHttpUrl\(data\.bookingUrl,\s*500\)/);
  assert.match(rules, /isValidImageUrl\(data\.imageUrl,\s*1000\)/);
  assert.match(rules, /request\.auth\.token\.email\.lower\(\)\s*==\s*'sakshampaudel58@gmail\.com'/);

  const usersSection = rules.slice(rules.indexOf('match /users/{userId}'), rules.indexOf('match /destinations/'));
  assert.match(usersSection, /incoming\(\)\.email\.lower\(\)\s*==\s*request\.auth\.token\.email\.lower\(\)/);

  const bizSection = rules.slice(rules.indexOf('match /businesses/{businessId}'), rules.indexOf('match /trips/'));
  assert.match(bizSection, /!\('rating' in incoming\(\)\)/);
  assert.match(bizSection, /!\('reviewCount' in incoming\(\)\)/);

  const proSection = rules.slice(rules.indexOf('match /pro_upgrade_requests/{requestId}'), rules.indexOf('match /custom_prompts/'));
  assert.match(proSection, /existing\(\)\.status\s*==\s*'pending'/);
});

test('Travel Stories, story comments, contact requests, and feedback enforce strict privacy & moderation rules', () => {
  const storiesSection = rules.slice(rules.indexOf('match /stories/{storyId}'), rules.indexOf('match /story_comments/{commentId}'));
  assert.match(storiesSection, /existing\(\)\.status\s*==\s*'published'\s*\|\|\s*isAdmin\(\)/);
  assert.match(storiesSection, /resource\.data\.status\s*==\s*'published'\s*\|\|\s*isAdmin\(\)/);
  assert.match(storiesSection, /allow create:\s*if\s*isValidSlug\(storyId\)\s*&&\s*isAdmin\(\)/);
  assert.match(storiesSection, /allow delete:\s*if\s*isValidSlug\(storyId\)\s*&&\s*isAdmin\(\)/);

  const commentsSection = rules.slice(
    rules.indexOf('match /story_comments/{commentId}'),
    rules.indexOf('match /contact_requests/{requestId}')
  );
  assert.match(commentsSection, /existing\(\)\.moderationStatus\s*==\s*'approved'/);
  assert.match(commentsSection, /resource\.data\.moderationStatus\s*==\s*'approved'/);
  assert.match(commentsSection, /isVerifiedUser\(\)/);
  assert.match(commentsSection, /incoming\(\)\.authorId\s*==\s*request\.auth\.uid/);
  assert.match(commentsSection, /incoming\(\)\.moderationStatus\s*==\s*'approved'/);
  assert.match(commentsSection, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(commentsSection, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(commentsSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['content',\s*'updatedAt'\]\)/);
  assert.match(commentsSection, /allow delete:\s*if\s*isValidId\(commentId\)\s*&&\s*\(isOwner\(existing\(\)\.authorId\)\s*\|\|\s*isAdmin\(\)\);/);

  const contactSection = rules.slice(
    rules.indexOf('match /contact_requests/{requestId}'),
    rules.indexOf('match /feedback_submissions/{feedbackId}')
  );
  assert.match(contactSection, /allow get:\s*if\s*isValidId\(requestId\)\s*&&\s*isAdmin\(\);/);
  assert.match(contactSection, /allow list:\s*if\s*isAdmin\(\);/);
  assert.match(contactSection, /incoming\(\)\.status\s*==\s*'new'/);
  assert.match(contactSection, /incoming\(\)\.adminNotes\s*==\s*''/);
  assert.match(contactSection, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(contactSection, /\(!\('userId' in incoming\(\)\)\s*\|\|\s*\(isVerifiedUser\(\)\s*&&\s*incoming\(\)\.userId\s*==\s*request\.auth\.uid\)\)/);
  assert.match(contactSection, /allow update:\s*if\s*isValidId\(requestId\)[\s\S]*isAdmin\(\)/);
  assert.match(contactSection, /allow delete:\s*if\s*isValidId\(requestId\)\s*&&\s*isAdmin\(\);/);

  const feedbackSection = rules.slice(rules.indexOf('match /feedback_submissions/{feedbackId}'));
  assert.match(feedbackSection, /allow get:\s*if\s*isValidId\(feedbackId\)\s*&&\s*isAdmin\(\);/);
  assert.match(feedbackSection, /allow list:\s*if\s*isAdmin\(\);/);
  assert.match(feedbackSection, /incoming\(\)\.status\s*==\s*'New'/);
  assert.match(feedbackSection, /incoming\(\)\.adminNotes\s*==\s*''/);
  assert.match(feedbackSection, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(feedbackSection, /\(!\('userId' in incoming\(\)\)\s*\|\|\s*\(isVerifiedUser\(\)\s*&&\s*incoming\(\)\.userId\s*==\s*request\.auth\.uid\)\)/);
  assert.match(feedbackSection, /allow update:\s*if\s*isValidId\(feedbackId\)[\s\S]*isAdmin\(\)/);
  assert.match(feedbackSection, /allow delete:\s*if\s*isValidId\(feedbackId\)\s*&&\s*isAdmin\(\);/);
});



