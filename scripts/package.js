'use strict';
/** Builds and verifies dist/job-application-autofill-<version>.zip for the CURRENT version (no bump). */
const fs = require('node:fs');
const path = require('node:path');
const { listFiles, buildZip } = require('./lib/build-zip');
const { verifyPackage, checkProfileEmpty } = require('./lib/checks');
const { readVersions, assertSynced } = require('./lib/version');

const root = path.join(__dirname, '..');

(async () => {
  const current = assertSynced(readVersions(root));
  const profileErrors = checkProfileEmpty(root);
  if (profileErrors.length) throw new Error(profileErrors[0]);
  const files = listFiles(root);
  const outFile = path.join(root, 'dist', `job-application-autofill-${current}.zip`);
  const built = await buildZip({ root, outFile, files });
  const report = verifyPackage({ zipPath: outFile, expectedFiles: files, root, expectedVersion: current });
  report.warnings.forEach((w) => console.warn(`warning: ${w}`));
  if (report.errors.length) throw new Error(`Package verification failed:\n  - ${report.errors.join('\n  - ')}`);
  console.log(`created ${path.relative(root, built.path)} (${fs.statSync(outFile).size} bytes, ${files.length} files)`);
  console.log(`sha256 ${built.sha256}`);
})().catch((error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});
