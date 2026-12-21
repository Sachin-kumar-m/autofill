'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { listFiles, buildZip } = require('../scripts/lib/build-zip.js');
const { verifyPackage, readZipEntries } = require('../scripts/lib/checks.js');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-zip-'));
  const write = (rel, text = 'x') => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('manifest.json', '{"manifest_version":3,"version":"1.0.0"}');
  write('src/a.js');
  write('src/deep/b.js');
  write('src/.DS_Store');
  write('src/b.js.map');
  write('config/profile.json', '{}');
  write('assets/icons/icon-16.png');
  write('tests/t.test.js');
  write('node_modules/lib/index.js');
  write('docs/PRIVACY.md');
  write('.env', 'SECRET=1');
  write('package.json', '{}');
  return dir;
}

test('listFiles packages only the allowlist and skips junk', () => {
  const dir = fixture();
  assert.deepEqual(listFiles(dir), [
    'assets/icons/icon-16.png',
    'config/profile.json',
    'manifest.json',
    'src/a.js',
    'src/deep/b.js'
  ]);
});

test('buildZip output matches the list, verifies, and is deterministic', async () => {
  const dir = fixture();
  const files = listFiles(dir);
  const out = path.join(dir, 'dist', 'x.zip');
  const first = await buildZip({ root: dir, outFile: out, files });
  assert.deepEqual(readZipEntries(fs.readFileSync(out)).sort(), files);
  const report = verifyPackage({ zipPath: out, expectedFiles: files, root: dir, expectedVersion: '1.0.0' });
  assert.deepEqual(report.errors, []);
  const second = await buildZip({ root: dir, outFile: path.join(dir, 'dist', 'y.zip'), files });
  assert.equal(first.sha256, second.sha256);
});

test('verifyPackage flags leaks, missing files, and a wrong version', async () => {
  const dir = fixture();
  const out = path.join(dir, 'dist', 'bad.zip');
  await buildZip({ root: dir, outFile: out, files: ['manifest.json', 'src/a.js', '.env', 'tests/t.test.js'] });
  const report = verifyPackage({ zipPath: out, expectedFiles: listFiles(dir), root: dir, expectedVersion: '2.0.0' });
  const text = report.errors.join('\n');
  assert.match(text, /\.env.*credentials/);
  assert.match(text, /tests\/t\.test\.js.*development-only/);
  assert.match(text, /unexpected file in zip: \.env/);
  assert.match(text, /missing from zip: src\/deep\/b\.js/);
  assert.match(text, /does not match 2\.0\.0/);
});

test('verifyPackage requires manifest.json at the root', async () => {
  const dir = fixture();
  const out = path.join(dir, 'dist', 'nomanifest.zip');
  await buildZip({ root: dir, outFile: out, files: ['src/a.js'] });
  const report = verifyPackage({ zipPath: out, expectedFiles: ['src/a.js'] });
  assert.match(report.errors.join('\n'), /manifest\.json must be at the root/);
});

test('readZipEntries rejects non-zip data', () => {
  assert.throws(() => readZipEntries(Buffer.from('not a zip at all, definitely not')), /Not a valid zip/);
});
