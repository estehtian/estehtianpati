import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootRulesPath = fileURLToPath(new URL('../firestore (1).rules', import.meta.url));
const publicRulesPath = fileURLToPath(new URL('../public/firestore (1).rules', import.meta.url));
const rootRules = readFileSync(rootRulesPath, 'utf8');
const publicRules = readFileSync(publicRulesPath, 'utf8');

test('root and public Firestore rule copies stay identical', () => {
  assert.equal(publicRules, rootRules);
});

test('Firestore rules keep a deny-by-default fallback', () => {
  assert.match(rootRules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('bounded string array validator checks every supported element slot', () => {
  assert.match(rootRules, /function isBoundedStringArray\(arr, maxLen\)/);
  assert.match(rootRules, /maxLen <= 15/);
  for (let index = 0; index < 15; index += 1) {
    const slotGuard = new RegExp(
      String.raw`arr\\.size\\(\\) <= ${index} \\|\\| \\(arr\\[${index}\\] is string && arr\\[${index}\\]\\.size\\(\\) <= 280\\)`,
    );
    assert.match(rootRules, slotGuard, `array element ${index} must be type- and length-checked`);
  }
});

test('post array fields retain their existing per-field maximum lengths', () => {
  assert.match(rootRules, /isBoundedStringArray\(data\.hookVariants, 5\)/);
  assert.match(rootRules, /isBoundedStringArray\(data\.visualCues, 12\)/);
  assert.match(rootRules, /isBoundedStringArray\(data\.hashtags, 15\)/);
});

test('user ownership and verified-email guards remain in place', () => {
  assert.match(rootRules, /function isVerifiedOwner\(userId\)/);
  assert.match(rootRules, /data\.ownerId == request\.auth\.uid/);
  assert.match(rootRules, /allow list: if false;/);
});
