'use strict';
/**
 * Builds the Chrome Web Store package from an allowlist of runtime files only.
 * Output is deterministic (sorted entries, fixed timestamps), so identical sources give an identical checksum.
 */
const archiver = require('archiver');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ALLOWLIST = ['manifest.json', 'assets', 'config', 'src'];
const EXCLUDED = [/(^|\/)\.DS_Store$/, /(^|\/)Thumbs\.db$/, /\.map$/, /(^|\/)\.git(\/|$)/, /~$/];
const FIXED_DATE = new Date('2020-01-01T00:00:00Z');

/**
 * Lists every file that will be packaged, as sorted POSIX-style relative paths.
 * @param {string} root project root
 * @param {string[]} [allowlist]
 * @returns {string[]}
 */
function listFiles(root, allowlist = ALLOWLIST) {
  const out = [];
  const walk = (rel) => {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) return;
    if (fs.statSync(full).isDirectory()) {
      for (const name of fs.readdirSync(full)) walk(path.posix.join(rel.split(path.sep).join('/'), name));
    } else if (!EXCLUDED.some((re) => re.test(rel))) {
      out.push(rel);
    }
  };
  allowlist.forEach(walk);
  return out.sort();
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * Creates the zip.
 * @param {{root: string, outFile: string, files?: string[]}} opts
 * @returns {Promise<{path: string, size: number, sha256: string, files: string[]}>}
 */
function buildZip({ root, outFile, files }) {
  const list = files || listFiles(root);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.rmSync(outFile, { force: true });
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outFile);
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', () =>
      resolve({ path: outFile, size: fs.statSync(outFile).size, sha256: sha256(outFile), files: list })
    );
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    // append() with a Buffer (not file()) keeps entry order strictly equal to the sorted list;
    // file() stats asynchronously, so entries can be written in a different order under load.
    for (const rel of list)
      archive.append(fs.readFileSync(path.join(root, rel)), { name: rel, date: FIXED_DATE, mode: 0o644 });
    archive.finalize();
  });
}

module.exports = { ALLOWLIST, listFiles, buildZip, sha256 };
