# Changelog

All notable changes to AdCheck will be documented in this file, starting from version `1.3.0`.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.0] - 2026-11-29

### Added
- **Popup version footer & sticky unsaved-changes banner:** Displays the installed extension version in the popup footer, pins a sticky bottom banner with a quick **Save** button whenever edits diverge from saved settings, highlights **Save settings**, and adds editor-scoped `Cmd/Ctrl+S` quick-save support.
- **Toggle shortcut & quick customization:** Added a `toggle-widget` keyboard command (`Alt+Shift+A`, or `⌥⇧A` on macOS) to expand or collapse the in-page widget, dynamic shortcut display in the popup and pull-tab tooltip, and a one-click **Change** button opening `chrome://extensions/shortcuts`.
- **Active blocked-route banner:** Displays a compact indicator (e.g., `⊘ 2 routes blocked`) in the widget header driven by Chrome's actually installed DNR session rules for the current tab, with sync-failure reporting in the popup.
- **Duplicate bundle load warnings:** Reconciles tracked network requests with Resource Timing to surface `Loaded N×` / `Requested N×` warnings for repeated script URLs and a `N URLs matched` badge when a broad pattern matches multiple distinct URLs.
- **Expandable values & one-click copy buttons:** Adds persistent `<details>` expanders for truncated cookies, localStorage values, window globals, and matched bundle URLs, plus one-click copy buttons (with clipboard fallback and copy feedback) for values, paths, attribute chips, and URLs.
- **"Failed only" filter & persistent collapsible groups:** Adds an `All / Failed` filter pill in the widget header and collapsible result groups whose closed state is remembered across reloads and tabs.

### Changed
- Removed the **Source** GitHub link from the popup footer while keeping **Report** and the version footer.
- Updated extension install buttons in `README.md` and `docs/index.md` to open in a new tab with `target="_blank" rel="noopener noreferrer"`, and refreshed feature docs in `docs/`.
