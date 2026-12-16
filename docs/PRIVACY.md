# Privacy

Job Application Autofill works entirely on your device.

- **What it stores:** the details you enter on the options page (name, email, phone, links, custom answers) and the field mappings you choose to remember. These are kept in `chrome.storage.local` in your browser profile.
- **What it never does:** send your details, page contents or usage data to any server. It makes no network requests and uses no analytics or remote code.
- **When it runs:** only when you click the toolbar button on a page. It uses the `activeTab` permission, so it can read and fill the current tab only after that click.
- **Permissions:** `activeTab` (act on the page you clicked on), `scripting` (inject the form scanner), `storage` (save your details locally).
- **Not handled:** it never submits an application, never reads password fields, and cannot attach files.
- **Removing your data:** use "Reset to config defaults" on the options page, or uninstall the extension.
