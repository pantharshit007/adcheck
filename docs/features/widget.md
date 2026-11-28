# Side Panel Widget

The **Side Panel Widget** is an in-page floating helper designed to give you instant, real-time feedback on ad-related elements directly on the publisher's website.

## Key Features

- **Real-Time Visibility**: It surfaces the status of your ad slots, network requests, and custom configuration checks right in your browser tab without having to switch to a different window or the Chrome DevTools.
- **Collapsible and Keyboard-Accessible**: Expand or collapse the widget via the pull-tab or the `Alt+Shift+A` (`⌥⇧A` on macOS) keyboard shortcut. You can view your current shortcut or click **Change** in the popup to customize it at `chrome://extensions/shortcuts`. The extension remembers the side of the screen (`↔`), collapsed state, and theme preference (`Auto`, `Dark`, or `Light`).
- **Style Isolation & Dark Mode**: The widget renders inside a Shadow DOM so host-page CSS resets and fonts cannot break its layout. In `Auto` mode, it adapts to dark-mode websites and your OS theme automatically.
- **Fast Triage (`All / Failed` Filter & Collapsible Groups)**: Switch the header filter pill to **Failed** to isolate failing checks immediately, and collapse individual result groups to reduce clutter — AdCheck remembers which groups you collapsed across reloads and tabs.
- **Active Blocked-Route Indicator**: Displays a compact banner (e.g., *2 routes blocked*) whenever route blocking is active so stale block rules never cause confusion while debugging.
- **Duplicate Bundle Warnings**: Surfaces a warning badge (e.g., `Loaded 2×`) when a configured bundle script is requested more than once on the same page.
- **Expandable Values & One-Click Copy**: Expand long cookie values, localStorage values, window globals, and matched bundle URLs inline, and copy values, paths, attribute chips, or URLs in one click.
- **Interactive Feedback**: Click page element rows to jump to and highlight ad slots on the page.

## Usage
Simply toggle the extension on from the popup, and the widget will appear on all non-ignored domains. It will present real-time DOM status and network tracking data based on the features enabled in your settings.
