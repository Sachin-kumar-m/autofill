# Releasing

## The short version

```
npm run ship -- patch --tag            # build a release locally: checks, version bump, zip, git tag
npm run ship -- patch --tag --publish  # the same, then upload to the Chrome Web Store and submit for review
npm run ship -- minor --dry-run        # rehearse: runs every check, writes nothing
npm run package                        # just rebuild the zip for the current version (no bump)
```

`<bump>` is `patch` (bug fixes), `minor` (new features) or `major` (breaking changes), or an exact `x.y.z`.
Add notes under **Unreleased** in `CHANGELOG.md` as you work; the release moves them under the new version.

## What `ship` does

1. **Preflight**: `npm test`, `npm run lint`, and `scripts/validate.js` (Manifest V3 and policy checks). Any failure stops the release.
2. **Version**: bumps `manifest.json`, `package.json` and `package-lock.json` together, refuses a version that already has a zip in `dist/` or a git tag, and updates `CHANGELOG.md`.
3. **Safety checks**: stops if `config/profile.json` contains any value (the file ships inside the package, so it would be public), and requires your credentials when `--publish` is used.
4. **Build**: zips only `manifest.json`, `assets/`, `config/` and `src/` into `dist/job-application-autofill-<version>.zip`. The zip is deterministic: the same sources always give the same checksum.
5. **Verify**: reads the finished zip back and checks that `manifest.json` is at the root, the contents match exactly, and no dev files or secrets slipped in. Prints the SHA-256.
6. **Publish** (`--publish`): asks for confirmation, uploads the zip, waits for processing, and submits it for review.
7. **Git** (`--tag`): commits the version files and creates an annotated tag `vX.Y.Z`. Nothing is pushed; run `git push origin main --follow-tags` yourself.

If anything fails before the store has accepted an upload (a failed check, a failed build, bad credentials, a network error), the version bump and the built zip are rolled back automatically. If the upload was accepted but the submit step failed, the bump is kept, because that version now exists on the store as a draft; finish the submission in the Developer Dashboard or release a higher version.
`--tag` only works when this folder is its own git repository and the working tree is clean.

## One-time setup for `--publish`

The API **cannot create a new store item**, so the first release is manual:

1. Sign in to the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/) with a Google account that has 2-step verification on.
2. Upload the zip from `npm run package`, then fill in the **Store listing** and **Privacy** tabs (see `STORE_LISTING.md`) and submit.
3. After that first version exists, later versions can go through `ship --publish`.

Then create API credentials:

1. In the [Google Cloud Console](https://console.cloud.google.com/), create or pick a project and enable the **Chrome Web Store API**.
2. Configure the **OAuth consent screen** (External) and add your own Google account as a test user.
3. Under **Credentials**, create an **OAuth client ID** of type _Web application_ with `https://developers.google.com/oauthplayground` as an authorized redirect URI.
4. Open the [OAuth Playground](https://developers.google.com/oauthplayground), choose _Use your own OAuth credentials_, enter the client ID and secret, add the scope `https://www.googleapis.com/auth/chromewebstore`, authorize with the Google account that owns the item, and exchange the code for tokens. Copy the **refresh token**.
5. Find your **Publisher ID** (Developer Dashboard, Publisher, Settings) and your 32-character **extension ID** (Package tab, or `chrome://extensions`).
6. Copy `.env.example` to `.env` and fill in the five values. `.env` is git-ignored; never commit it.

## Troubleshooting

| Message                                                                | Cause and fix                                                                                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `config/profile.json contains personal values`                         | Empty the file. Keep your real details on the options page, which stores them in the browser only.                                                                             |
| `--tag needs this folder to be its own git repository`                 | Run `git init` here. A repo in a parent folder (such as your home folder) is deliberately ignored.                                                                             |
| `Git tag vX.Y.Z already exists` / `A package for X.Y.Z already exists` | Pick a higher version, or delete the stale tag or zip if it was never released.                                                                                                |
| `HTTP 400 ... invalid_grant`                                           | The refresh token expired or was revoked. Google can expire tokens after 7 days while the consent screen is in _Testing_ status. Repeat step 4, or publish the consent screen. |
| Upload fails because the version did not increase                      | The store already has this version or a higher one. Bump again.                                                                                                                |
| `publish` is rejected after you changed visibility in the dashboard    | Publish once by hand in the dashboard with the new visibility; the API works again afterwards.                                                                                 |
| Upload state `FAILED`                                                  | Open the item in the Developer Dashboard; it shows the validation error for the uploaded package.                                                                              |

Review by Google takes time and cannot be sped up. Check the status in the dashboard.
