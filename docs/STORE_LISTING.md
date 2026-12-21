# Chrome Web Store listing

Ready-to-paste text and the assets the dashboard asks for. Review it once against the current dashboard wording before submitting.

## Text

**Name:** Job Application Autofill

**Summary** (132 characters max; this is also the manifest description):
Scans job application forms, fills them from your saved profile, and highlights the ones it is unsure about.

**Description:**

Job Application Autofill fills in the repetitive parts of online job applications from details you save once.

How it works

- Save your details (name, email, phone, links, work history answers) on the options page.
- Open a job application, click the toolbar icon, and choose Fill form.
- Every field gets a confidence score. Confident matches are filled. Uncertain fields are left empty and outlined in red so you can fill them yourself; medium-confidence fields are filled and outlined in amber so you can double-check.
- A message on the page tells you when every required field is filled.

Good to know

- It never submits an application for you.
- It never touches password fields.
- Resume uploads can't be automated by browsers, so file fields are highlighted for you.
- Teach it unusual field labels from the popup; it remembers them for that site or for all sites.
- Your details stay in your browser. Nothing is sent to any server.

## Single purpose

Fill job application forms from the user's saved details and flag fields it is unsure about.

## Permission justifications

| Permission  | Justification                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | Lets the extension read and fill the form on the page the user is currently viewing, only after they click the toolbar icon. |
| `scripting` | Injects the form scanner and filler into that page when the user clicks Fill form or Scan page.                              |
| `storage`   | Saves the user's details, remembered field mappings, and preferences locally in the browser.                                 |

No host permissions, no remote code, no background network requests.

## Privacy tab

- **Remote code:** No. All code is in the package.
- **Data handling:** The extension processes personal details the user types in (name, email, phone, address, employment information) and keeps them in `chrome.storage.local`. It does not transmit, sell or share any data. Answer the dashboard's data-type questions with that in mind, and read its current definitions of "collect" before ticking boxes.
- **Privacy policy:** host `docs/PRIVACY.md` at a public URL (for example, the file's page in your GitHub repository) and paste the link if the dashboard asks for one.

## Assets

| Asset            | Requirement                                                                                                                         | Status                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Store icon       | 128x128 PNG inside the package (`assets/icons/icon-128.png`). Recommended artwork is 96x96 with 16 px transparent padding per side. | Present; the current artwork fills the whole canvas, so consider adding the padding |
| Screenshots      | At least 1, up to 5; 1280x800 or 640x400, full bleed with square corners                                                            | Needed                                                                              |
| Small promo tile | 440x280, required                                                                                                                   | Needed                                                                              |
| Marquee promo    | 1400x560, optional (used if the item is featured)                                                                                   | Optional                                                                            |

Screenshot ideas: the options page with sample (fake) details; a form after Fill form with a red and an amber field visible; the popup showing "Show scoring details"; the completion message on a page. Use made-up data only, never your real details.
