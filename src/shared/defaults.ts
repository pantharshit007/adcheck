/// <reference path="./types.ts" />

namespace AdCheckShared {
	export const STORAGE_KEY = "adcheck-settings";
	export const SITE_OVERRIDE_STORAGE_KEY = "adcheck-site-overrides";
	export const SITE_PICK_SELECTION_PREFIX = "adcheck-site-pick-selection:";
	export const WIDGET_COLLAPSED_GROUPS_STORAGE_KEY = "adcheck-widget-collapsed-groups";
	export const WIDGET_GROUP_KEYS = [
		"bundles",
		"domIds",
		"classNames",
		"attributes",
		"cookies",
		"localStorageKeys",
		"windowGlobals",
	] as const;
	export const TAB_STATE_PREFIX = "adcheck-tab-state:";
	export const MAX_NETWORK_HISTORY = 200;
	export const DEFAULT_WAIT_MS = 5000;

		export const DEFAULT_SETTINGS: Settings = {
			enabled: false,
			widgetCollapsed: false,
			widgetSide: "right",
			widgetTheme: "auto",
			bundles: ["script.js"],
		classNames: [],
		domIds: [],
		attributes: [],
			cookies: [],
			localStorageKeys: [],
			ignoredDomains: [],
			windowGlobals: [],
			blockedRoutesEnabled: true,
			blockedRoutes: [],
			displayNames: {},
		};

	export const LABELED_SECTIONS: readonly LabeledSectionKey[] = ["attributes", "cookies", "localStorageKeys"];

	export function isLabeledSection(key: string): key is LabeledSectionKey {
		return (LABELED_SECTIONS as readonly string[]).includes(key);
	}

	export function getDisplayName(settings: Settings, section: LabeledSectionKey, value: string): string {
		return settings.displayNames[section]?.[value] || value;
	}

	// Keep only non-empty names for entries that still exist and differ from the entry itself.
	export function normalizeDisplayNames(value: unknown, settings: Pick<Settings, LabeledSectionKey>): DisplayNames {
		const result: DisplayNames = {};
		if (!value || typeof value !== "object" || Array.isArray(value)) return result;
		for (const section of LABELED_SECTIONS) {
			const names = (value as Record<string, unknown>)[section];
			if (!names || typeof names !== "object" || Array.isArray(names)) continue;
			const cleaned: Record<string, string> = {};
			for (const entry of settings[section]) {
				const name = (names as Record<string, unknown>)[entry];
				if (typeof name === "string" && name.trim() && name.trim() !== entry) cleaned[entry] = name.trim();
			}
			if (Object.keys(cleaned).length) result[section] = cleaned;
		}
		return result;
	}

	export const SETTINGS_SECTIONS = [
		{
			key: "bundles",
			title: "Bundle or script names",
			description: "Scripts that should load on the page. A name such as prebid or gpt.js matches any script whose address contains it. Advanced: filename:exact.js, url:text (includes query), or regex:pattern.",
			placeholder: "e.g. adscript.js",
		},
		{
			key: "domIds",
			title: "Page element IDs",
			description: "Add IDs for ad slots or wrappers you want to jump to.",
			placeholder: "e.g. ad-container",
		},
		{
			key: "classNames",
			title: "CSS class names",
			description: "Look for page elements that carry these class names.",
			placeholder: "e.g. video-player",
		},
		{
			key: "attributes",
			title: "Attribute names",
			description: "Find values like section IDs or ad unit metadata anywhere in the DOM.",
			placeholder: "e.g. data-ad-unit",
		},
		{
			key: "cookies",
			title: "Cookie names",
			description: "Check the browser cookies your ad setup depends on.",
			placeholder: "e.g. user_id",
		},
		{
			key: "localStorageKeys",
			title: "Local storage keys",
			description: "Verify page storage keys such as session or targeting data.",
			placeholder: "e.g. targeting_params",
		},
		{
			key: "ignoredDomains",
			title: "Ignored domains",
			description:
				"Skip AdCheck by domain name (including subdomains), bare regex on the hostname, or /pattern/ / regex:pattern to match the full page URL.",
			placeholder: "example.com or google|github\\.com",
		},
	] as const;

	export function cloneDefaultSettings(): Settings {
		return {
			enabled: DEFAULT_SETTINGS.enabled,
			widgetCollapsed: DEFAULT_SETTINGS.widgetCollapsed,
			widgetSide: DEFAULT_SETTINGS.widgetSide,
			widgetTheme: DEFAULT_SETTINGS.widgetTheme,
			bundles: [...DEFAULT_SETTINGS.bundles],
			classNames: [...DEFAULT_SETTINGS.classNames],
			domIds: [...DEFAULT_SETTINGS.domIds],
			attributes: [...DEFAULT_SETTINGS.attributes],
			cookies: [...DEFAULT_SETTINGS.cookies],
			localStorageKeys: [...DEFAULT_SETTINGS.localStorageKeys],
			ignoredDomains: [...DEFAULT_SETTINGS.ignoredDomains],
			windowGlobals: DEFAULT_SETTINGS.windowGlobals.map((entry) => ({ ...entry })),
			blockedRoutesEnabled: DEFAULT_SETTINGS.blockedRoutesEnabled,
			blockedRoutes: DEFAULT_SETTINGS.blockedRoutes.map((entry) => ({ ...entry })),
			displayNames: {},
		};
	}

	export function mergeSettings(candidate?: Partial<Settings> | null): Settings {
		const defaults = cloneDefaultSettings();
		if (!candidate) {
			return defaults;
		}

		const merged: Settings = {
			enabled: typeof candidate.enabled === "boolean" ? candidate.enabled : defaults.enabled,
			widgetCollapsed:
				typeof candidate.widgetCollapsed === "boolean"
					? candidate.widgetCollapsed
					: defaults.widgetCollapsed,
			widgetSide: candidate.widgetSide === "left" ? "left" : defaults.widgetSide,
			widgetTheme:
				candidate.widgetTheme === "light" || candidate.widgetTheme === "dark" || candidate.widgetTheme === "auto"
					? candidate.widgetTheme
					: defaults.widgetTheme,
			bundles: normalizeEntries(candidate.bundles, defaults.bundles),
			classNames: normalizeEntries(candidate.classNames, defaults.classNames),
			domIds: normalizeEntries(candidate.domIds, defaults.domIds),
			attributes: normalizeEntries(candidate.attributes, defaults.attributes),
			cookies: normalizeEntries(candidate.cookies, defaults.cookies),
			localStorageKeys: normalizeEntries(candidate.localStorageKeys, defaults.localStorageKeys),
			ignoredDomains: normalizeEntries(candidate.ignoredDomains, defaults.ignoredDomains),
			windowGlobals: normalizeWindowGlobals(
				(candidate as Record<string, unknown>).windowGlobals,
				defaults.windowGlobals,
			),
			blockedRoutesEnabled:
				typeof candidate.blockedRoutesEnabled === "boolean"
					? candidate.blockedRoutesEnabled
					: defaults.blockedRoutesEnabled,
			blockedRoutes: normalizeBlockedRoutes(
				(candidate as Record<string, unknown>).blockedRoutes,
				defaults.blockedRoutes,
			),
			displayNames: {},
		};
		merged.displayNames = normalizeDisplayNames(candidate.displayNames, merged);
		return merged;
	}

	export function normalizeEntries(value: unknown, fallback: string[] = []): string[] {
		if (!Array.isArray(value)) {
			return [...fallback];
		}

		const unique = new Set<string>();
		for (const item of value) {
			if (typeof item !== "string") {
				continue;
			}
			const normalized = item.trim();
			if (normalized) {
				unique.add(normalized);
			}
		}

		return Array.from(unique);
	}

	export function matchesIgnoredDomain(entry: string, hostname: string, pageUrl: string): boolean {
		const trimmed = entry.trim();
		const regex = parseIgnoredDomainRegex(trimmed);
		if (regex) {
			regex.lastIndex = 0;
			if (regex.test(hostname)) {
				return true;
			}
			// Bare regex patterns (e.g. "google|youtube" or "(?:google|youtube)")
			// match only the hostname so article slugs or query params like
			// "?utm_source=google" don't falsely ignore unrelated websites.
			// Explicit /pattern/ or regex:pattern rules test both hostname and full URL.
			const isExplicitRegex = /^\/.+\/[dgimsuvy]*$/.test(trimmed) || trimmed.startsWith("regex:");
			if (!isExplicitRegex) {
				return false;
			}
			regex.lastIndex = 0;
			return regex.test(pageUrl);
		}

		const normalizedDomain = normalizeIgnoredDomain(trimmed);
		if (!normalizedDomain) {
			return false;
		}

		return hostname === normalizedDomain || hostname.endsWith(`.${normalizedDomain}`);
	}

	export function parseIgnoredDomainRegex(entry: string): RegExp | null {
		const trimmed = entry.trim();
		if (!trimmed) {
			return null;
		}

		const slashMatch = trimmed.match(/^\/(.+)\/([dgimsuvy]*)$/);
		if (slashMatch) {
			try {
				return new RegExp(slashMatch[1], slashMatch[2]);
			} catch {
				return null;
			}
		}

		if (!trimmed.startsWith("regex:")) {
			if (!looksLikeRegexPattern(trimmed)) {
				return null;
			}

			try {
				return new RegExp(trimmed, "i");
			} catch {
				return null;
			}
		}

		try {
			return new RegExp(trimmed.slice("regex:".length));
		} catch {
			return null;
		}
	}

	export function normalizeIgnoredDomain(entry: string): string {
		const trimmed = entry.trim().toLowerCase();
		if (!trimmed) {
			return "";
		}

		try {
			return new URL(
				trimmed.includes("://") ? trimmed : `https://${trimmed}`,
			).hostname.toLowerCase();
		} catch {
			return trimmed
				.replace(/^https?:\/\//, "")
				.split("/")[0]
				.split(":")[0]
				.toLowerCase();
		}
	}

	export function looksLikeRegexPattern(value: string): boolean {
		return /[|()[\]{}+*$^\\]/.test(value);
	}


	export function tabStateStorageKey(tabId: number): string {
		return `${TAB_STATE_PREFIX}${tabId}`;
	}

	export function createEmptyTabState(): NetworkTabState {
		return {
			history: [],
			activeRequests: [],
			lastUpdatedAt: null,
		};
	}

	export function normalizeSiteOverrides(value: unknown): SiteOverrideRule[] {
		if (!Array.isArray(value)) {
			return [];
		}

		const overrides: SiteOverrideRule[] = [];
		for (const entry of value) {
			if (!entry || typeof entry !== "object") {
				continue;
			}

			const candidate = entry as Partial<SiteOverrideRule>;
			const hostname =
				typeof candidate.hostname === "string" ? candidate.hostname.trim().toLowerCase() : "";
			const selector = typeof candidate.selector === "string" ? candidate.selector.trim() : "";
			const htmlSnippet =
				typeof candidate.htmlSnippet === "string" ? candidate.htmlSnippet.trim() : "";
			const placement = normalizePlacement(candidate.placement);
			const enabled = typeof candidate.enabled === "boolean" ? candidate.enabled : true;
			const updatedAt = typeof candidate.updatedAt === "number" ? candidate.updatedAt : Date.now();

			if (!hostname || !selector || !htmlSnippet) {
				continue;
			}

			overrides.push({
				hostname,
				selector,
				placement,
				htmlSnippet,
				enabled,
				updatedAt,
			});
		}

		return overrides.sort((left, right) => right.updatedAt - left.updatedAt);
	}

	export function normalizePlacement(value: unknown): SiteOverridePlacement {
		return value === "beforebegin" ||
			value === "afterbegin" ||
			value === "beforeend" ||
			value === "afterend"
			? value
			: "afterend";
	}

	export function findSiteOverrideForHostname(
		overrides: SiteOverrideRule[],
		hostname: string,
	): SiteOverrideRule | null {
		const normalizedHostname = hostname.trim().toLowerCase();
		return overrides.find((entry) => entry.hostname === normalizedHostname) ?? null;
	}

	export function sitePickSelectionStorageKey(hostname: string): string {
		return `${SITE_PICK_SELECTION_PREFIX}${hostname.trim().toLowerCase()}`;
	}

	export function normalizeCollapsedGroups(value: unknown): string[] {
		if (!Array.isArray(value)) {
			return [];
		}

		const validKeys = new Set<string>(WIDGET_GROUP_KEYS);
		const unique = new Set<string>();
		for (const item of value) {
			if (typeof item === "string" && validKeys.has(item)) {
				unique.add(item);
			}
		}

		return Array.from(unique);
	}

	export function normalizeWindowGlobals(
		value: unknown,
		fallback: WindowGlobalEntry[] = [],
	): WindowGlobalEntry[] {
		if (!Array.isArray(value)) {
			return fallback.map((entry) => ({ ...entry }));
		}

		const entries: WindowGlobalEntry[] = [];
		for (const item of value) {
			if (!item || typeof item !== "object") {
				continue;
			}

			const candidate = item as Partial<WindowGlobalEntry>;
			const path = typeof candidate.path === "string" ? candidate.path.trim() : "";
			if (!path) {
				continue;
			}

			const label = typeof candidate.label === "string" ? candidate.label.trim() : "";
			entries.push({
				path,
				awaitBundle: typeof candidate.awaitBundle === "string" ? candidate.awaitBundle.trim() : "",
				...(label && label !== path ? { label } : {}),
			});
		}

		return entries;
	}

	export function normalizeBlockedRoutes(
		value: unknown,
		fallback: BlockedRouteEntry[] = [],
	): BlockedRouteEntry[] {
		if (!Array.isArray(value)) {
			return fallback.map((entry) => ({ ...entry }));
		}

		const entries: BlockedRouteEntry[] = [];
		const seen = new Set<string>();
		for (const item of value) {
			if (typeof item === "string") {
				const normalized = item.trim();
				if (!normalized || seen.has(normalized)) {
					continue;
				}
				seen.add(normalized);
				entries.push({ value: normalized, enabled: true });
				continue;
			}

			if (!item || typeof item !== "object") {
				continue;
			}

			const candidate = item as Partial<BlockedRouteEntry>;
			const valueText = typeof candidate.value === "string" ? candidate.value.trim() : "";
			if (!valueText || seen.has(valueText)) {
				continue;
			}

			seen.add(valueText);
			entries.push({
				value: valueText,
				enabled: typeof candidate.enabled === "boolean" ? candidate.enabled : true,
			});
		}

		return entries;
	}
  // Bare names keep the original, forgiving behaviour: a case-insensitive match
  // anywhere in the host and path (for example "apinstreambundle" matches
  // ".../apinstreambundle.js"). Query strings and fragments are ignored so a
  // parameter such as "?lib=gpt.js" cannot satisfy a check.
  export function matchesBundle(pattern: string, url: string, resourceType: string): boolean {
    if (resourceType !== "script") return false;
    try {
      if (pattern.startsWith("regex:")) return new RegExp(pattern.slice(6)).test(url);
      if (pattern.startsWith("url:")) return url.toLowerCase().includes(pattern.slice(4).toLowerCase());
      const parsed = new URL(url);
      if (pattern.startsWith("filename:")) {
        return parsed.pathname.split("/").pop()?.toLowerCase() === pattern.slice(9).toLowerCase();
      }
      return `${parsed.host}${parsed.pathname}`.toLowerCase().includes(pattern.toLowerCase());
    } catch { return false; }
  }

  export function redactRequestUrl(value: string): string {
    try { const url = new URL(value); return url.origin + url.pathname; }
    catch { return ""; }
  }

  export function parseCookieString(value: string): Map<string, string> {
    const result = new Map<string, string>();
    for (const pair of value.split(";")) {
      const index = pair.indexOf("=");
      if (index < 0) continue;
      const name = pair.slice(0, index).trim();
      const raw = pair.slice(index + 1).trim();
      try { result.set(name, decodeURIComponent(raw)); }
      catch { result.set(name, raw); }
    }
    return result;
  }

}
