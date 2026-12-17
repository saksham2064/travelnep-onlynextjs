import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ASSISTANT_CHAT_STORAGE_KEY,
  clearLocalUserStorage,
  getAssistantChatStorageKey,
  loadScopedConversations,
  saveScopedConversations,
  type StorageLike,
} from '../src/lib/accountCleanup.ts';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('AI chat storage keys are strictly separated per account UID and guest', () => {
  const guestKey = getAssistantChatStorageKey(null);
  const keyA = getAssistantChatStorageKey('user_alpha_1');
  const keyB = getAssistantChatStorageKey('user_beta_2');

  assert.notEqual(guestKey, keyA);
  assert.notEqual(guestKey, keyB);
  assert.notEqual(keyA, keyB);
  assert.equal(getAssistantChatStorageKey('   '), guestKey);
});

test('Conversations saved by Account A cannot be read by Account B or Guest, and legacy shared key is purged', () => {
  const storage = new MemoryStorage();

  // Seed legacy unscoped shared chat key from older builds
  storage.setItem(
    ASSISTANT_CHAT_STORAGE_KEY,
    JSON.stringify([
      {
        id: 'legacy_chat_1',
        title: 'Private legacy secret itinerary',
        updatedAt: '2026-12-10T00:00:00.000Z',
        messages: [{ id: 'm0', role: 'user', content: 'My passport details' }],
      },
    ])
  );

  // Save Account A conversation
  saveScopedConversations(storage, 'uid_account_a', [
    {
      id: 'chat_a_1',
      title: 'Account A secret Langtang plan',
      updatedAt: '2026-12-17T00:00:00.000Z',
      messages: [{ id: 'm1', role: 'user', content: 'Private note for Account A' }],
    },
  ]);

  // Legacy shared key must have been purged rather than preserved or migrated
  assert.equal(storage.getItem(ASSISTANT_CHAT_STORAGE_KEY), null);

  // Account A reads only Account A's chat
  const loadedA = loadScopedConversations<{ id: string; title: string; messages: unknown[] }>(
    storage,
    'uid_account_a'
  );
  assert.ok(loadedA);
  assert.equal(loadedA.length, 1);
  assert.equal(loadedA[0].id, 'chat_a_1');

  // Account B sees NO chats from Account A or legacy storage
  const loadedB = loadScopedConversations(storage, 'uid_account_b');
  assert.equal(loadedB, null);

  // Guest sees NO chats from Account A or legacy storage
  const loadedGuest = loadScopedConversations(storage, null);
  assert.equal(loadedGuest, null);
});

test('clearLocalUserStorage(uid) clears only that account and guest storage while leaving other accounts untouched', async () => {
  const fakeStorage = new MemoryStorage();
  const prevWindow = (globalThis as { window?: unknown }).window;

  saveScopedConversations(fakeStorage, 'uid_delete_me', [
    { id: 'del_chat', title: 'Delete me', updatedAt: '2026-12-17T00:00:00.000Z', messages: [] },
  ]);
  saveScopedConversations(fakeStorage, 'uid_other_user', [
    { id: 'keep_chat', title: 'Keep me', updatedAt: '2026-12-17T00:00:00.000Z', messages: [] },
  ]);
  saveScopedConversations(fakeStorage, null, [
    { id: 'guest_chat', title: 'Guest', updatedAt: '2026-12-17T00:00:00.000Z', messages: [] },
  ]);

  (globalThis as { window?: unknown }).window = {
    localStorage: fakeStorage,
    sessionStorage: new MemoryStorage(),
  };

  try {
    await clearLocalUserStorage('uid_delete_me');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }

  assert.equal(loadScopedConversations(fakeStorage, 'uid_delete_me'), null);
  assert.equal(loadScopedConversations(fakeStorage, null), null);

  const otherChats = loadScopedConversations<{ id: string; messages: unknown[] }>(
    fakeStorage,
    'uid_other_user'
  );
  assert.ok(otherChats);
  assert.equal(otherChats[0].id, 'keep_chat');
});

test('AssistantView, AppContext, and WalletContext enforce UID-scoped isolation and auth guards', () => {
  const assistantSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/AssistantView.tsx'),
    'utf-8'
  );
  const appCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/AppContext.tsx'),
    'utf-8'
  );
  const walletCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/WalletContext.tsx'),
    'utf-8'
  );

  // AssistantView must not use the old global unscoped key
  assert.doesNotMatch(assistantSrc, /localStorage\.(getItem|setItem)\(['"]nepal-companion-chats-v1['"]/);
  assert.match(assistantSrc, /getAssistantChatStorageKey/);
  assert.match(assistantSrc, /chatState\.scopeKey !== chatStorageKey/);
  assert.match(assistantSrc, /abortCtrlRef\.current\?\.abort\(\)/);

  // AppContext must clear state on any UID transition (including uidA -> uidB) and clear drafts on sign-out
  assert.match(appCtxSrc, /prevAuthUidRef\.current/);
  assert.match(appCtxSrc, /clearLocalUserStorage\(deletedUid\)/);

  // WalletContext must reset wallet state on UID switch and expose 401 refresh retry
  assert.match(walletCtxSrc, /prevWalletUidRef\.current/);
  assert.match(walletCtxSrc, /fetchAiWithAuthRetry/);
});
