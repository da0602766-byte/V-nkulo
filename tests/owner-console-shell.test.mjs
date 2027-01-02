import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the owner page shares the community frame, menus and notifications', () => {
  const shell = read('app/vk/owner/Owner.tsx');
  for (const part of [/<Rail/, /<Top/, /<Dock/, /PilotNotificationCenter/]) assert.match(shell, part);
  assert.match(read('app/proprietario/page.tsx'), /vk\/owner\/Owner/);
});

test('replaced owner screens are gone together with their sidebar rules', () => {
  for (const file of ['OwnerWorkspace.tsx', 'OwnerConsoleShell.tsx', 'OwnerOperationsWorkspace.tsx', 'PlatformOptimizerWorkspace.tsx']) assert.equal(existsSync(new URL(`../app/components/${file}`, import.meta.url)), false);
  assert.doesNotMatch(read('app/owner-console.css'), /\.oc-(?:sidebar|nav|topbar)\b/);
});

test('owner console stylesheet loads after legacy owner styles', () => {
  const layout = read('app/layout.tsx');
  assert.ok(layout.indexOf('./owner-console.css') > layout.indexOf('./owner-workspace.css'));
});
