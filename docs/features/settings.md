# Configuration Settings

AdCheck allows you to set up precise tracking for different items through the main popup settings. These configurations define what the extension will check on the active page.

## Available Configurations

- **Bundles or script names**: Tell AdCheck which ad scripts should load on the page. You can specify names like `adscript.js`.
- **Page element IDs**: Add IDs for ad slots or wrappers you want to jump to. It verifies if the element exists in the DOM.
- **CSS class names**: Look for page elements that carry these specific class names, ensuring that target items are rendered correctly.
- **Attribute names**: Find values like section IDs or ad unit metadata anywhere in the DOM (e.g., `data-ad-unit`).
- **Cookie names**: Check the browser cookies your ad setup depends on (e.g., `user_id`), ensuring the user session or targeting is populated.
- **Local storage keys**: Verify page storage keys such as session or targeting data.
- **Ignored domains**: Skip AdCheck entirely on matching domains or URLs.
  - **Plain domain** (e.g., `example.com`): Matches the domain and all of its subdomains (such as `www.example.com`). Plain entries without regex syntax (even with a path like `example.com/admin`) are normalized to their hostname and match the whole domain.
  - **Bare regex** (e.g., `google|github|youtube` or `(?:google|github)\.com`): Matches **only the hostname** (case-insensitive), so words in article paths or query parameters (like `?utm_source=google`) will not accidentally ignore unrelated websites.
  - **Explicit URL regex** (`/pattern/`, `/pattern/i`, or `regex:pattern`): Tested against **both the hostname and the full-page URL** — a match against either ignores the page. Use this when you want to match specific paths or file types, such as `/example\.com\/admin/i` or `/\.xml(?:\?.*)?$/i`.
- **Window Globals Inspector**: Safely inspect and track values from the page's `window` object. This supports deep-path access and "await bundle" dependencies to ensure data is checked only after certain scripts load.
- **Blocked Routes**: Define network routes that AdCheck should block to simulate environments without certain scripts or network calls. This is useful for ad testing and validation. When active, the in-page widget also shows a compact blocked-routes indicator.

## Popup Convenience

- **Unsaved-Changes Indicator**: Editing any form field highlights the **Save settings** button and shows a reminder banner until changes are saved.
- **Quick Save Shortcut**: Press `Cmd+S` (macOS) or `Ctrl+S` (Windows/Linux) anywhere in the popup to save immediately.
- **Toggle Shortcut**: Shows your current widget toggle shortcut (default `Alt+Shift+A` / `⌥⇧A` on macOS) with a one-click **Change** button that opens `chrome://extensions/shortcuts`.
- **Version Footer**: The current installed AdCheck version is displayed at the bottom of the popup alongside the Report link.
