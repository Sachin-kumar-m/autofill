'use strict';
/**
 * Pre-publish checks against Chrome Web Store / Manifest V3 rules:
 * MV3, no remote code, referenced files exist, minimal permissions, valid config JSON.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const errors = [];
const warnings = [];
const exists = (p) => fs.existsSync(path.join(root, p));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const check = (cond, msg) => {
  if (!cond) errors.push(msg);
};

const manifest = JSON.parse(read('manifest.json'));
check(manifest.manifest_version === 3, 'manifest_version must be 3');
check(/^\d+(\.\d+){0,3}$/.test(manifest.version), 'version must be 1-4 dot-separated integers');
check(manifest.name && manifest.name.length <= 75, 'name is required and must be <= 75 characters');
check(
  manifest.description && manifest.description.length <= 132,
  'description is required and must be <= 132 characters'
);

const ALLOWED = new Set(['activeTab', 'scripting', 'storage']);
for (const p of manifest.permissions || [])
  check(ALLOWED.has(p), `unexpected permission: ${p} (keep permissions minimal)`);
check(
  !manifest.host_permissions && !manifest.content_scripts,
  'no static host permissions / content scripts: injection is on demand via activeTab'
);
check(!manifest.background || !manifest.background.persistent, 'persistent background pages are not allowed in MV3');
check(
  !manifest.content_security_policy ||
    !/unsafe-eval|unsafe-inline|https?:/.test(JSON.stringify(manifest.content_security_policy)),
  'CSP must not allow unsafe-eval / inline / remote sources'
);

const files = [
  ...Object.values(manifest.icons || {}),
  manifest.action && manifest.action.default_popup,
  manifest.options_ui && manifest.options_ui.page,
  manifest.background && manifest.background.service_worker
].filter(Boolean);
for (const f of files) check(exists(f), `manifest references missing file: ${f}`);

const constants = read('src/shared/constants.js');
for (const m of constants.matchAll(/'((?:src|config)\/[^']+\.(?:js|json))'/g))
  check(exists(m[1]), `constants.js references missing file: ${m[1]}`);

for (const name of ['profile', 'field-mappings', 'messages', 'settings']) {
  try {
    JSON.parse(read(`config/${name}.json`));
  } catch (e) {
    errors.push(`config/${name}.json is not valid JSON: ${e.message}`);
  }
}

const walk = (dir) =>
  fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
for (const f of walk('src')) {
  const body = read(f);
  if (f.endsWith('.html'))
    check(
      !/<script[^>]+src=["']https?:/i.test(body) && !/<script(?![^>]*src)[^>]*>/i.test(body),
      `${f}: remote or inline scripts are not allowed`
    );
  if (f.endsWith('.js')) {
    check(!/\beval\s*\(|new Function\s*\(/.test(body), `${f}: eval / new Function are not allowed`);
    check(!/import\s*\(\s*['"]https?:/.test(body), `${f}: remote module imports are not allowed`);
    if (/fetch\(\s*['"]https?:/.test(body)) warnings.push(`${f}: makes a network request: update the privacy policy`);
  }
}
check(exists('docs/PRIVACY.md'), 'docs/PRIVACY.md is missing');

warnings.forEach((w) => console.warn(`warning: ${w}`));
if (errors.length) {
  errors.forEach((e) => console.error(`error: ${e}`));
  process.exit(1);
}
console.log('manifest and package checks passed');
