'use strict';
/**
 * Version handling: semver bumps, syncing manifest.json + package.json, changelog entries.
 * Files are edited with a targeted replace so existing formatting is preserved.
 */
const fs = require('node:fs');
const path = require('node:path');

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const VERSION_LINE = /^(\s{2}"version"\s*:\s*)"[^"]*"/m;

/** @param {string} v @returns {number[]} */
function parse(v) {
  const m = SEMVER.exec(String(v).trim());
  if (!m) throw new Error(`"${v}" is not a valid x.y.z version`);
  return m.slice(1).map(Number);
}

/** @returns {-1|0|1} */
function compare(a, b) {
  const [pa, pb] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

/**
 * Resolves "patch" | "minor" | "major" | an explicit x.y.z into the next version.
 * An explicit version must be higher than the current one.
 * @param {string} current
 * @param {string} spec
 */
function nextVersion(current, spec) {
  const [maj, min, pat] = parse(current);
  switch (spec) {
    case 'major':
      return `${maj + 1}.0.0`;
    case 'minor':
      return `${maj}.${min + 1}.0`;
    case 'patch':
      return `${maj}.${min}.${pat + 1}`;
    default:
      parse(spec);
      if (compare(spec, current) <= 0) throw new Error(`Version ${spec} must be higher than the current ${current}`);
      return spec;
  }
}

/** Replaces the top-level "version" value, leaving all other formatting alone. */
function setVersionInText(text, version) {
  if (!VERSION_LINE.test(text)) throw new Error('Could not find a top-level "version" field');
  return text.replace(VERSION_LINE, `$1"${version}"`);
}

function readVersions(root) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).version;
  return { manifest: read('manifest.json'), pkg: read('package.json') };
}

/** The two files must agree before we bump anything. */
function assertSynced(versions) {
  if (versions.manifest !== versions.pkg) {
    throw new Error(
      `manifest.json (${versions.manifest}) and package.json (${versions.pkg}) versions differ; align them first`
    );
  }
  return versions.manifest;
}

/**
 * Refuses a version that already exists as a built zip or a git tag.
 * @param {string} version
 * @param {{zipExists?: boolean, tags?: string[]}} state
 */
function assertUnused(version, state) {
  if (state.zipExists) throw new Error(`A package for ${version} already exists in dist/`);
  if ((state.tags || []).includes(`v${version}`)) throw new Error(`Git tag v${version} already exists`);
}

/**
 * Writes the version into manifest.json, package.json and (if present) package-lock.json.
 * Returns the original file contents so a caller can roll back.
 */
function writeVersion(root, version) {
  const originals = {};
  const remember = (file) => {
    const full = path.join(root, file);
    originals[full] = fs.readFileSync(full, 'utf8');
    return full;
  };
  for (const file of ['manifest.json', 'package.json']) {
    const full = remember(file);
    fs.writeFileSync(full, setVersionInText(originals[full], version));
  }
  if (fs.existsSync(path.join(root, 'package-lock.json'))) {
    const full = remember('package-lock.json');
    const lock = JSON.parse(originals[full]);
    lock.version = version;
    if (lock.packages && lock.packages['']) lock.packages[''].version = version;
    fs.writeFileSync(full, `${JSON.stringify(lock, null, 2)}\n`);
  }
  return originals;
}

function restore(originals) {
  for (const [file, text] of Object.entries(originals)) fs.writeFileSync(file, text);
}

/**
 * Moves the Unreleased heading's content under a new dated release heading.
 * @param {string} text CHANGELOG.md content
 */
function applyChangelog(text, version, date) {
  if (!/^## \[Unreleased\]/m.test(text)) throw new Error('CHANGELOG.md needs a "## [Unreleased]" heading');
  return text.replace(/^## \[Unreleased\][ \t]*$/m, `## [Unreleased]\n\n## [${version}] - ${date}`);
}

/** True when nothing has been written under the Unreleased heading. */
function unreleasedIsEmpty(text) {
  const m = /^## \[Unreleased\][ \t]*\n([\s\S]*?)(?=^## \[|(?![\s\S]))/m.exec(text);
  return !m || m[1].trim() === '';
}

module.exports = {
  unreleasedIsEmpty,
  parse,
  compare,
  nextVersion,
  setVersionInText,
  readVersions,
  assertSynced,
  assertUnused,
  writeVersion,
  restore,
  applyChangelog
};
