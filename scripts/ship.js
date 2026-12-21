#!/usr/bin/env node
'use strict';
/**
 * Release command.   npm run ship -- <patch|minor|major|x.y.z> [--tag] [--publish] [--dry-run] [--yes]
 *
 *   1 preflight (tests, lint, policy validation)   2 version   3 safety checks
 *   4 build zip   5 verify zip   6 publish (optional)   7 git commit + tag (optional)
 */
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const version = require('./lib/version');
const { listFiles, buildZip } = require('./lib/build-zip');
const { verifyPackage, checkProfileEmpty } = require('./lib/checks');
const webstore = require('./lib/webstore');

const ROOT = path.join(__dirname, '..');
const HELP = `Usage: npm run ship -- <patch|minor|major|x.y.z> [options]

  --tag        commit the version bump and create a git tag (nothing is pushed)
  --publish    upload to the Chrome Web Store and submit for review (needs .env credentials)
  --dry-run    run every check and build to a temp folder; change nothing
  --yes, -y    skip the confirmation before publishing
  --help, -h   show this help`;

/** @param {string[]} argv */
function parseArgs(argv) {
  const opts = { bump: null, version: null, tag: false, publish: false, dryRun: false, yes: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['patch', 'minor', 'major'].includes(a)) opts.bump = a;
    else if (/^\d+\.\d+\.\d+$/.test(a)) opts.version = a;
    else if (a === '--version') opts.version = argv[++i];
    else if (a === '--tag') opts.tag = true;
    else if (a === '--publish') opts.publish = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Unknown argument: ${a}\n\n${HELP}`);
  }
  if (!opts.help && !opts.bump && !opts.version) throw new Error(`Say how to bump the version.\n\n${HELP}`);
  if (opts.bump && opts.version) throw new Error('Use either patch/minor/major or an explicit version, not both');
  return opts;
}

/* ---------- small helpers ---------- */

const log = {
  step: (t) => console.log(`\n▸ ${t}`),
  ok: (t) => console.log(`  ✔ ${t}`),
  warn: (t) => console.warn(`  ! ${t}`),
  info: (t) => console.log(`    ${t}`)
};

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** True only when this project folder is itself the git repo (not a parent such as the home folder). */
function ownsGitRepo() {
  try {
    return fs.realpathSync(git(['rev-parse', '--show-toplevel'])) === fs.realpathSync(ROOT);
  } catch {
    return false;
  }
}

function confirm(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(`${question} (y/N) `, (a) => {
      rl.close();
      resolve(/^y(es)?$/i.test(a.trim()));
    })
  );
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

/* ---------- main ---------- */

async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) return console.log(HELP);
  const repoOk = ownsGitRepo();
  if (opts.tag && !repoOk)
    throw new Error(
      '--tag needs this folder to be its own git repository (run "git init" here; a parent-folder repo is not used)'
    );
  if (opts.tag && !opts.dryRun && git(['status', '--porcelain']))
    throw new Error('--tag needs a clean working tree: commit or stash your changes first');

  log.step('1/7 Safety checks');
  // config/profile.json ships inside the package, so personal values in it would become public.
  const profileErrors = checkProfileEmpty(ROOT);
  if (profileErrors.length) throw new Error(profileErrors[0]);
  log.ok('config/profile.json is empty, so no personal data will be packaged');
  let creds = null;
  if (opts.publish) {
    creds = webstore.loadConfig(ROOT);
    if (creds.missing.length)
      throw new Error(
        `--publish needs these in .env or the environment: ${creds.missing.join(', ')} (see .env.example)`
      );
    log.ok('Web Store credentials found');
  }

  log.step('2/7 Preflight');
  run('npm', ['test', '--silent']);
  run('npm', ['run', 'lint', '--silent']);
  run('node', [path.join('scripts', 'validate.js')]);
  log.ok('tests, lint and manifest policy checks passed');
  if (!opts.tag && repoOk && git(['status', '--porcelain']))
    log.warn('you have uncommitted changes (they are not part of any git tag)');

  log.step('3/7 Version');
  const current = version.assertSynced(version.readVersions(ROOT));
  const next = version.nextVersion(current, opts.bump || opts.version);
  const zipName = `job-application-autofill-${next}.zip`;
  const zipPath = path.join(ROOT, 'dist', zipName);
  version.assertUnused(next, {
    zipExists: fs.existsSync(zipPath),
    tags: repoOk ? git(['tag', '--list']).split('\n') : []
  });
  log.ok(`${current} → ${next}${opts.dryRun ? ' (dry run: not written)' : ''}`);

  // The zip is built and verified in a temp folder and only copied into dist/ once it passes,
  // so a package that failed verification is never left behind.
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-ship-'));
  let originals = null;
  try {
    if (!opts.dryRun) {
      originals = version.writeVersion(ROOT, next);
      const changelog = path.join(ROOT, 'CHANGELOG.md');
      if (fs.existsSync(changelog)) {
        originals[changelog] = fs.readFileSync(changelog, 'utf8');
        if (version.unreleasedIsEmpty(originals[changelog])) {
          log.warn('CHANGELOG.md has no notes under Unreleased; the new version entry will be empty');
        }
        fs.writeFileSync(
          changelog,
          version.applyChangelog(originals[changelog], next, new Date().toISOString().slice(0, 10))
        );
      } else log.warn('no CHANGELOG.md found; skipped');
    }

    log.step('4/7 Build');
    const files = listFiles(ROOT);
    const stagedZip = path.join(stage, zipName);
    const built = await buildZip({ root: ROOT, outFile: stagedZip, files });
    log.ok(`${files.length} files, ${kb(built.size)}`);

    log.step('5/7 Verify');
    const report = verifyPackage({
      zipPath: stagedZip,
      expectedFiles: files,
      root: ROOT,
      expectedVersion: opts.dryRun ? current : next
    });
    report.warnings.forEach(log.warn);
    if (report.errors.length) throw new Error(`Package verification failed:\n  - ${report.errors.join('\n  - ')}`);
    log.ok('manifest.json at root, contents match the allowlist, no dev files or secrets');
    log.info(`sha256 ${built.sha256}`);

    if (!opts.dryRun) {
      fs.mkdirSync(path.dirname(zipPath), { recursive: true });
      fs.copyFileSync(stagedZip, zipPath);
      log.ok(`saved ${path.relative(ROOT, zipPath)}`);
    }
  } catch (error) {
    if (originals) {
      version.restore(originals);
      log.warn('version bump rolled back');
    }
    throw error;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }

  if (opts.dryRun) {
    log.step('6/7 Publish');
    log.info(opts.publish ? 'dry run: would upload and submit for review' : 'skipped');
    log.step('7/7 Git');
    log.info(opts.tag ? `dry run: would commit and tag v${next}` : 'skipped');
    return console.log('\nDry run finished. Nothing was changed.');
  }

  log.step('6/7 Publish');
  if (!opts.publish) log.info('skipped (add --publish to upload to the Chrome Web Store)');
  else {
    try {
      await publishToStore(creds.config, zipPath, next, opts);
    } catch (error) {
      if (!error.uploaded) {
        // Nothing reached the store, so don't burn a version number or leave an unreleased zip behind.
        version.restore(originals);
        fs.rmSync(zipPath, { force: true });
        error.message += '\nNothing was uploaded, so the version bump was rolled back.';
      }
      throw error;
    }
  }

  log.step('7/7 Git');
  if (!opts.tag) log.info('skipped (add --tag to commit and tag)');
  else {
    const toStage = ['manifest.json', 'package.json', 'package-lock.json', 'CHANGELOG.md'].filter((f) =>
      fs.existsSync(path.join(ROOT, f))
    );
    git(['add', ...toStage]);
    git(['commit', '-m', `Release v${next}`]);
    git(['tag', '-a', `v${next}`, '-m', `Release v${next}`]);
    log.ok(`committed and tagged v${next}`);
    log.info('push with: git push origin main --follow-tags');
  }

  console.log(`\nShipped v${next}: ${path.relative(ROOT, zipPath)}`);
}

/**
 * Uploads and submits. Errors carry `uploaded` so the caller knows whether the store already has this version.
 */
async function publishToStore(config, zipPath, next, opts) {
  const fail = (message, uploaded) => Object.assign(new Error(message), { uploaded });
  if (!opts.yes && !(await confirm(`Upload v${next} to the Chrome Web Store and submit it for review?`))) {
    throw fail('Publish cancelled.', false);
  }
  let uploaded = false;
  try {
    const token = await webstore.getAccessToken(config);
    await webstore.uploadPackage(config, token, zipPath);
    uploaded = true;
    log.ok('upload accepted');
    await webstore.publish(config, token);
    log.ok('submitted for review (it goes live once Google approves it)');
  } catch (error) {
    const reason = webstore.redact(error.message, config);
    throw fail(
      uploaded
        ? `Web Store step failed after the upload was accepted: ${reason}\nv${next} is now on the store as a draft, so the version bump is kept. Finish the submission in the Developer Dashboard, or release a higher version.`
        : `Web Store step failed before the upload was accepted: ${reason}`,
      uploaded
    );
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`\n✖ ${error.message}`);
    process.exit(1);
  });
}

module.exports = { parseArgs };
