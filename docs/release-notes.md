---
title: Release Notes
description: Release notes and changelog for AdCheck.
---

<style>
.rn-wrap {
  max-width: 780px;
  margin: 0 auto;
  padding: 12px 0 40px;
}

.rn-heading {
  text-align: center;
  font-size: 2rem;
  font-weight: 700;
  margin: 0 0 2rem;
  border-bottom: none !important;
}

.rn-list {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.rn-entry {
  display: grid;
  grid-template-columns: 118px 72px minmax(0, 1fr);
  gap: 0.75rem 1rem;
  align-items: baseline;
}

.rn-date {
  color: #57606a;
  font-size: 0.95rem;
  white-space: nowrap;
}

.rn-version {
  font-size: 0.95rem;
  font-weight: 600;
  color: #24292f;
  white-space: nowrap;
}

.rn-body {
  min-width: 0;
}

.rn-summary {
  margin: 0;
  font-size: 0.98rem;
  line-height: 1.55;
  color: #24292f;
}

.rn-details {
  margin-top: 0.35rem;
}

.rn-details summary {
  display: inline-block;
  font-size: 0.92rem;
  color: #57606a;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
  list-style: none;
  user-select: none;
}

.rn-details summary::-webkit-details-marker {
  display: none;
}

.rn-details summary:hover {
  color: #24292f;
}

.rn-details[open] summary {
  margin-bottom: 0.9rem;
}

.rn-section {
  margin: 0.9rem 0 0;
}

.rn-section:first-of-type {
  margin-top: 0.4rem;
}

.rn-section-title {
  margin: 0 0 0.35rem;
  font-size: 0.95rem;
  font-weight: 700;
  color: #24292f;
}

.rn-items {
  margin: 0;
  padding: 0;
  list-style: none;
}

.rn-items li {
  position: relative;
  padding-left: 1rem;
  margin: 0.25rem 0;
  font-size: 0.93rem;
  line-height: 1.5;
  color: #32383f;
}

.rn-items li::before {
  content: "–";
  position: absolute;
  left: 0;
  color: #57606a;
}

@media (max-width: 640px) {
  .rn-entry {
    grid-template-columns: auto auto;
    gap: 0.25rem 0.75rem;
  }

  .rn-body {
    grid-column: 1 / -1;
  }
}
</style>

<div class="rn-wrap">
  <h1 class="rn-heading">Release Notes</h1>

  <div class="rn-list">
    <article class="rn-entry" id="v1-3-0">
      <div class="rn-date">Nov 29, 2026</div>
      <div class="rn-version">v1.3.0</div>
      <div class="rn-body">
        <p class="rn-summary">
          Sticky unsaved-changes bar with Cmd/Ctrl+S save, toggle keyboard shortcut, active blocked-route banner, duplicate bundle warnings, expandable values with one-click copy, Failed-only filter, and persistent collapsible groups.
        </p>
        <details class="rn-details" open>
          <summary>See full changelog</summary>

          <div class="rn-section">
            <p class="rn-section-title">New Features</p>
            <ul class="rn-items">
              <li>Sticky unsaved-changes banner at the bottom of the popup with a quick Save button, highlighted Save settings state, and editor-scoped Cmd/Ctrl+S save support.</li>
              <li>Keyboard shortcut (Alt+Shift+A / ⌥⇧A on macOS) to expand or collapse the in-page widget, live shortcut display in the popup and pull-tab tooltip, and a Change button opening chrome://extensions/shortcuts.</li>
              <li>Active blocked-route banner in the widget header driven by Chrome's actually installed DNR session rules for the current tab, with sync-failure reporting in the popup.</li>
              <li>Duplicate bundle load warnings (Loaded N× / Requested N×) and distinct multi-URL matching (N URLs matched) reconciled across tracked network history and Resource Timing.</li>
              <li>Expandable full values and matched URLs (preserving open state across refreshes) plus one-click copy buttons for values, paths, attribute chips, and URLs.</li>
              <li>All / Failed filter pill in the widget header and collapsible result groups whose closed state persists across reloads and tabs.</li>
              <li>Popup version footer displaying the current installed AdCheck version.</li>
            </ul>
          </div>

          <div class="rn-section">
            <p class="rn-section-title">Improvements</p>
            <ul class="rn-items">
              <li>Removed the redundant Source link from the popup footer while keeping Report and the version indicator.</li>
              <li>Updated extension install buttons in docs and README to open in a new tab and refreshed feature documentation.</li>
            </ul>
          </div>
        </details>
      </div>
    </article>
  </div>
</div>
