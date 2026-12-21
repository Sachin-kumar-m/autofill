'use strict';
/**
 * Release safety checks: what is inside the zip, and that no personal data or secrets ship with it.
 */
const fs = require('node:fs');
const path = require('node:path');

const FORBIDDEN_IN_PACKAGE = [
  { re: /(^|\/)\.env/i, why: 'environment file (may hold credentials)' },
  { re: /\.(pem|key|p12|pfx)$/i, why: 'private key material' },
  { re: /service[-_]?account.*\.json$/i, why: 'service account credentials' },
  { re: /^(tests|node_modules|scripts|dist|docs)\//, why: 'development-only folder' },
  { re: /(^|\/)(package(-lock)?\.json|\.git[^/]*|\.prettierrc|eslint\.config\.js)$/, why: 'development-only file' }
];
const LARGE_PACKAGE_BYTES = 10 * 1024 * 1024;

/**
 * Reads entry names straight from a zip's central directory (no extra dependency).
 * @param {Buffer} buffer
 * @returns {string[]}
 */
function readZipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a valid zip file (no end-of-central-directory record)');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Corrupt zip central directory');
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    names.push(buffer.toString('utf8', offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

/**
 * Verifies the finished zip. Returns blocking errors and non-blocking warnings.
 * @param {{zipPath: string, expectedFiles: string[], root?: string, expectedVersion?: string}} opts
 * @returns {{errors: string[], warnings: string[], entries: string[]}}
 */
function verifyPackage({ zipPath, expectedFiles, root, expectedVersion }) {
  const errors = [];
  const warnings = [];
  const buffer = fs.readFileSync(zipPath);
  const entries = readZipEntries(buffer).filter((n) => !n.endsWith('/'));

  if (!entries.includes('manifest.json')) errors.push('manifest.json must be at the root of the zip');
  const expected = new Set(expectedFiles);
  for (const name of entries) if (!expected.has(name)) errors.push(`unexpected file in zip: ${name}`);
  for (const name of expected) if (!entries.includes(name)) errors.push(`missing from zip: ${name}`);
  for (const name of entries) {
    const hit = FORBIDDEN_IN_PACKAGE.find((f) => f.re.test(name));
    if (hit) errors.push(`${name}: ${hit.why} must not be packaged`);
  }
  if (buffer.length > LARGE_PACKAGE_BYTES)
    warnings.push(`package is ${(buffer.length / 1048576).toFixed(1)} MB, which is unusually large for this extension`);
  if (expectedVersion && root) {
    const manifest = readManifest(root);
    if (!manifest || manifest.version !== expectedVersion) {
      errors.push(
        `manifest.json version ${manifest ? manifest.version : '(unreadable)'} does not match ${expectedVersion}`
      );
    }
  }
  return { errors, warnings, entries };
}

function readManifest(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** Collects the keys of every non-empty string in a nested object. Values are never returned. */
function filledKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') keys.push(...filledKeys(v, key));
    else if (String(v ?? '').trim() !== '') keys.push(key);
  }
  return keys;
}

/**
 * config/profile.json ships inside the package, so it must be empty: it would be public otherwise.
 * @param {string} root
 * @returns {string[]} error messages (names the keys, never the values)
 */
function checkProfileEmpty(root) {
  const file = path.join(root, 'config', 'profile.json');
  if (!fs.existsSync(file)) return [];
  const filled = filledKeys(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!filled.length) return [];
  return [
    `config/profile.json contains personal values (${filled.join(', ')}). Empty them before releasing; use the options page for your real details.`
  ];
}

module.exports = { readZipEntries, verifyPackage, checkProfileEmpty, filledKeys, FORBIDDEN_IN_PACKAGE };
