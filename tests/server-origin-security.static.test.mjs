import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const serverPath = fileURLToPath(new URL('../server.ts', import.meta.url));
const serverSource = readFileSync(serverPath, 'utf8');

test('production TikTok redirect requires a configured HTTPS APP_URL', () => {
  assert.match(serverSource, /function getConfiguredAppOrigin\(\)/);
  assert.match(serverSource, /process\.env\.NODE_ENV === 'production'[\s\S]{0,180}APP_URL must be configured as an HTTPS origin in production/);
  assert.match(serverSource, /parsed\.protocol !== 'https:' && !isLocalDevelopment/);
});

test('OAuth popup accepts only exact configured app origins', () => {
  assert.match(serverSource, /ALLOWED_APP_ORIGINS/);
  assert.match(serverSource, /configured\.origin === parsed\.origin/);
  assert.doesNotMatch(serverSource, /host\.endsWith\('\.run\.app'\)/);
});

test('local HTTP origin is restricted to non-production development', () => {
  assert.match(serverSource, /process\.env\.NODE_ENV !== 'production'/);
  assert.match(serverSource, /configured\.protocol === 'https:' \|\| isLocalDevelopment/);
});
