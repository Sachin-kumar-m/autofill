'use strict';
/** Builds dist/job-application-autofill-<version>.zip containing only runtime files. */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, `job-application-autofill-${version}.zip`);
fs.rmSync(out, { force: true });
execFileSync('zip', ['-r', '-q', out, 'manifest.json', 'assets', 'config', 'src'], { cwd: root, stdio: 'inherit' });
console.log(`created ${path.relative(root, out)}`);
