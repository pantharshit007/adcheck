declare namespace AdCheckShared {
  type CheckStatus = "pending" | "pass" | "fail";
  type WidgetTheme = "auto" | "light" | "dark";
  type SiteOverridePlacement = "beforebegin" | "afterbegin" | "beforeend" | "afterend";

  interface SiteOverrideRule {
    hostname: string;
    selector: string;
    placement: SiteOverridePlacement;
    htmlSnippet: string;
    enabled: boolean;
    updatedAt: number;
  }

  interface SitePickerSelection {
    hostname: string;
    selector: string;
    tagName: string;
    dimensionsLabel: string;
    updatedAt: number;
  }

  interface UserScriptStatus {
    available: boolean;
    chromeMajorVersion: number | null;
    message: string;
  }

  interface WindowGlobalEntry {
    path: string;
    awaitBundle: string;
    /** Optional short name shown in the widget instead of the full path. */
    label?: string;
  }

  interface Settings {
    enabled: boolean;
    widgetCollapsed: boolean;
    widgetSide: "left" | "right";
    widgetTheme: WidgetTheme;
    bundles: string[];
    classNames: string[];
    domIds: string[];
    attributes: string[];
    cookies: string[];
    localStorageKeys: string[];
    ignoredDomains: string[];
    windowGlobals: WindowGlobalEntry[];
    blockedRoutesEnabled: boolean;
    blockedRoutes: BlockedRouteEntry[];
    /** Optional short names shown in the widget, keyed by section and then by entry. */
    displayNames: DisplayNames;
  }

  type LabeledSectionKey = "attributes" | "cookies" | "localStorageKeys";
  type DisplayNames = Partial<Record<LabeledSectionKey, Record<string, string>>>;

  interface BlockedRouteEntry {
    value: string;
    enabled: boolean;
  }

  interface NetworkHistoryEntry {
    url: string;
    requestId: string;
    resourceType: string;
    startedAt: number;
    completedAt: number;
    loadTimeMs: number | null;
    status: "completed" | "error";
    error?: string;
    statusCode?: number;
    matchedChecks?: string[];
  }

  interface ActiveNetworkRequest {
    matchedChecks?: string[];
    url: string;
    requestId: string;
    resourceType: string;
    startedAt: number;
  }

  interface NetworkTabState {
    history: NetworkHistoryEntry[];
    activeRequests: ActiveNetworkRequest[];
    lastUpdatedAt: number | null;
  }

  interface CheckResultBase {
    key: string;
    label: string;
    status: CheckStatus;
    explanation: string;
    detail: string;
    detailIsHtml?: boolean;
    failureMessage?: string;
    /** The configured name when `label` is a custom display name. */
    sourceName?: string;
  }

  interface BundleCheckResult extends CheckResultBase {
    matchedUrl?: string;
    matchedUrls?: string[];
    loadTimeMs?: number | null;
    loadCount?: number;
    requestCount?: number;
    duplicateUrlCount?: number;
  }

  interface DomCheckResult extends CheckResultBase {
    targetId: string;
    found: boolean;
  }

  interface AttributeValueSummary {
    value: string;
    count: number;
  }

  interface AttributeCheckResult extends CheckResultBase {
    attributeName: string;
    values: AttributeValueSummary[];
  }

  interface StorageCheckResult extends CheckResultBase {
    storageKind: "cookie" | "localStorage";
    valuePreview?: string;
  }

  interface WindowGlobalCheckResult extends CheckResultBase {
    path: string;
    rawValue: string;
    valueType: string;
    isLargeObject: boolean;
  }

  interface PageCheckSnapshot {
    bundles: BundleCheckResult[];
    classNames: CheckResultBase[];
    domIds: DomCheckResult[];
    attributes: AttributeCheckResult[];
    cookies: StorageCheckResult[];
    localStorageKeys: StorageCheckResult[];
    windowGlobals: WindowGlobalCheckResult[];
    lastRunAt: number;
  }

  interface WindowGlobalReadResult {
    path: string;
    type: string;
    value: string;
    error?: string;
  }

  interface RuntimeMessage {
    type:
      | "GET_SETTINGS"
      | "GET_TAB_NETWORK_STATE"
      | "REFRESH_TAB_NETWORK_STATE"
      | "GET_USER_SCRIPT_STATUS"
      | "NETWORK_ACTIVITY_UPDATED"
      | "SET_ACTION_SUCCESS_STATE"
      | "SYNC_ACTION_STATE"
      | "START_SITE_PICKER"
      | "CANCEL_SITE_PICKER"
      | "EXECUTE_SITE_OVERRIDE_SCRIPT"
      | "READ_WINDOW_GLOBALS"
      | "SYNC_BLOCKED_ROUTE_RULES"
      | "GET_TAB_BLOCKED_ROUTES_COUNT"
      | "BLOCKED_ROUTES_UPDATED"
      | "GET_WIDGET_SHORTCUT"
      | "TOGGLE_WIDGET";
    allPass?: boolean;
    installedCount?: number;
    scriptCode?: string;
    scriptCredentials?: RequestCredentials;
    scriptUrl?: string;
    windowGlobalPaths?: string[];
  }

  const WIDGET_CSS: string;
}
