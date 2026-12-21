# Job Application Autofill

A Manifest V3 Chrome extension that scans a job application page, fills every field it can identify from your saved details, highlights the ones it is unsure about, and tells you when all required fields are done.

## Install (developer mode)

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Choose **Load unpacked** and select this folder (the one containing `manifest.json`).
3. The options page opens on first install. Enter your details and choose **Save changes**.

## Use

1. Open a job application page and click the toolbar icon.
2. **Fill form** fills the page. **Scan page** only reports what it would do. **Clear highlights** removes the markers.
3. Fields are marked on the page:
   - **Red outline**: low confidence or couldn't be filled (not filled for you). Hover for the reason.
   - **Amber dashed outline**: filled, but only medium confidence. Double-check it.
   - No outline: filled with high confidence.
4. For red fields, the popup offers **Fill this field with…** so you can pick the right detail. Choose "This site only" or "All sites" and it is remembered next time.
5. A message appears on the page when every required field is filled. It also fires after you finish the last highlighted field by hand.

It never submits the form for you, never touches password fields, and cannot attach files (browsers block that), so resume uploads are always highlighted.

## Edit your details and texts

| What                                                                                  | Where                                                                 |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Your details (defaults)                                                               | `config/profile.json`                                                 |
| Your details (day to day)                                                             | Extension options page (saved in browser storage, overrides the file) |
| How fields are recognised (keywords, negative keywords, synonyms, per-site overrides) | `config/field-mappings.json`                                          |
| Every piece of UI / toast / tooltip text                                              | `config/messages.json`                                                |
| Confidence weights, thresholds, highlight colours, behaviour switches                 | `config/settings.json`                                                |

After editing a file in `config/`, click the reload icon for the extension on `chrome://extensions`.
Add a new standard field by adding a key to `profile.json` and a matching entry under `fields` in `field-mappings.json`. For one-off questions, use **Custom answers** on the options page.

## How confidence works

For each field and each possible detail, the extension scores several clues from 0 to 1 and combines them:

`confidence = 1 − Π (1 − weight × score)` over the clues present.

| Clue                               | Weight                     |
| ---------------------------------- | -------------------------- |
| `autocomplete` attribute           | 0.97                       |
| `<label>` text                     | 0.90                       |
| `aria-label` / `aria-labelledby`   | 0.85                       |
| `name` / `id`                      | 0.65                       |
| placeholder                        | 0.55                       |
| input type (`email`, `tel`, `url`) | 0.45 (0.8 for email/phone) |
| nearby text / fieldset legend      | 0.30                       |

Text clues score 1.0 for an exact phrase, 0.75–1.0 when the keyword phrase sits inside the label, 0.95 for the same letters ignoring spaces ("e-mail"), and up to 0.6 for typo-tolerant partial overlap. Then:

- A **negative keyword** ("confirm", "company"…) multiplies the score by 0.45.
- If the **top two candidates are close**, the score is multiplied by 0.6–1.0 depending on the margin.
- If the saved value **can't go in the control** (bad email, no matching dropdown option), the score is capped at 0.35–0.4.
- Learned mappings and per-site overrides are treated as 100%.

≥ 0.75 is **high**, ≥ 0.50 **medium**, below that **low**. Low-confidence fields are not filled; they are highlighted. Open **Show scoring details** in the popup to see each clue's contribution for every field.

## Project layout

```
manifest.json
config/            profile, field-mappings, messages, settings (edit these)
src/
  background/      service worker (opens options on install)
  content/         scanner, confidence, matcher, filler, highlighter, notifier, content-script
  popup/           toolbar popup
  options/         details editor
  shared/          text-utils, option-matcher, storage, config-loader, constants
assets/icons/
docs/PRIVACY.md
tests/             unit tests + jsdom end-to-end test
scripts/           validate.js, package.js, ship.js (release command), lib/ (version, zip, checks, Web Store client)
```

Scripts are plain classic scripts sharing a `JAF` namespace, so there is no build step.

## Development

```
npm install
npm test            # unit + integration tests
npm run lint
npm run format
npm run validate    # manifest / policy checks
npm run package     # dist/job-application-autofill-<version>.zip
npm run ship        # versioned, verified release (see Release)
```

## Release

```
npm run ship -- patch --tag            # checks, version bump, verified zip, git tag
npm run ship -- patch --tag --publish  # also upload to the Chrome Web Store and submit for review
npm run ship -- minor --dry-run        # rehearse without changing anything
```

See [docs/RELEASING.md](docs/RELEASING.md) for the full routine and one-time store setup, and [docs/STORE_LISTING.md](docs/STORE_LISTING.md) for listing text and assets.

## Known limits

- Fields inside cross-origin iframes can't be reached with the `activeTab` permission alone.
- Fully custom widgets (non-native dropdowns, rich-text editors) aren't filled; if they hide a native control they may be listed, otherwise they're skipped.
- A native dropdown that already shows a real option (not a "Select…" placeholder) is treated as user-chosen and left alone.
- Sensitive questions (gender, ethnicity, consent checkboxes) have no built-in mappings on purpose. Add your own if you want them filled.
