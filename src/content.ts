/// <reference path="./shared/types.ts" />
/// <reference path="./shared/build-info.ts" />

(() => {
	type Settings = AdCheckShared.Settings;
	type NetworkTabState = AdCheckShared.NetworkTabState;
	type PageCheckSnapshot = AdCheckShared.PageCheckSnapshot;
	type CheckResultBase = AdCheckShared.CheckResultBase;
	type BundleCheckResult = AdCheckShared.BundleCheckResult;
	type DomCheckResult = AdCheckShared.DomCheckResult;
	type AttributeCheckResult = AdCheckShared.AttributeCheckResult;
	type StorageCheckResult = AdCheckShared.StorageCheckResult;
	type WindowGlobalCheckResult = AdCheckShared.WindowGlobalCheckResult;
	type RuntimeMessage = AdCheckShared.RuntimeMessage;
	type SiteOverrideRule = AdCheckShared.SiteOverrideRule;
	type SitePickerSelection = AdCheckShared.SitePickerSelection;
	type SiteOverrideScriptStep =
		| {
			kind: "external";
			loadResult: Promise<"loaded" | "failed">;
			placeholder: Comment;
			script: HTMLScriptElement;
			scriptUrl: string;
			scriptCredentials: RequestCredentials;
			waitForLoad: boolean;
			canUseFallback: boolean;
		}
		| {
			kind: "inline";
			scriptCode: string;
		};
	type PreparedSiteOverride = {
		nodes: Node[];
		scriptSteps: SiteOverrideScriptStep[];
	};

	const pageWindow = window as Window & {
		__ADCHECK_BOOTSTRAPPED__?: boolean;
		navigation?: EventTarget;
	};

	const ROOT_ID = "adcheck-root";
	const HIGHLIGHT_CLASS = "adcheck-target-highlight";
	const PICKER_OVERLAY_ID = "adcheck-picker-overlay";
	const PICKER_LABEL_ID = "adcheck-picker-label";
	const APPLIED_OVERRIDE_ATTRIBUTE = "data-adcheck-site-override";
	const COPY_ICON_SVG =
		'<svg class="adcheck-copy-icon" viewBox="0 0 16 16" width="11" height="11" fill="none" aria-hidden="true"><rect x="5" y="5" width="8" height="9" rx="1.5" stroke="currentColor" stroke-width="1.5"/><path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
	const CHECK_ICON_SVG =
		'<svg class="adcheck-copy-icon" viewBox="0 0 16 16" width="11" height="11" fill="none" aria-hidden="true"><path d="M3 8.5L6.5 12L13 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	const FAIL_ICON_SVG =
		'<svg class="adcheck-copy-icon" viewBox="0 0 16 16" width="11" height="11" fill="none" aria-hidden="true"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
	const HELP_COPY = {
		bundles: "Checks whether the ad script made a network request on this page.",
		classNames: "Looks through the page for elements using this CSS class name.",
		domIds: "Checks whether this page element ID exists and lets you jump to it.",
		attributes: "Finds every value used for this attribute anywhere in the page markup.",
		cookies: "Verifies whether this browser cookie is available to the page.",
		localStorageKeys: "Checks whether this page stored the key in local storage.",
		windowGlobals: "Reads a value from the page's window object using dot-path access.",
	} as const;

	const state: {
		settings: Settings;
		snapshot: PageCheckSnapshot;
		networkState: NetworkTabState;
		deadlineAt: number | null;
		root: HTMLDivElement | null;
		shadowRoot: ShadowRoot | null;
		colorSchemeMedia: MediaQueryList | null;
		colorSchemeListener: (() => void) | null;
		pageThemeObserver: MutationObserver | null;
		deadlineHandle: number | null;
		pollHandle: number | null;
		rowHints: Record<string, string>;
		lastRenderSignature: string;
		activeSiteOverride: SiteOverrideRule | null;
		siteOverrideObserver: MutationObserver | null;
		pickerActive: boolean;
		pickerHoveredElement: Element | null;
		pickerMoveHandler: ((event: MouseEvent) => void) | null;
		pickerClickHandler: ((event: MouseEvent) => void) | null;
		pickerKeyHandler: ((event: KeyboardEvent) => void) | null;
		infoTooltipEl: HTMLDivElement | null;
		infoTooltipTarget: HTMLButtonElement | null;
		infoTooltipRaf: number | null;
		infoTooltipHideTimeout: number | null;
		filterMode: "all" | "failed";
		collapsedGroups: Set<string>;
		openDisclosures: Set<string>;
		copyFeedback: Map<string, "copied" | "failed">;
		installedBlockedRoutesCount: number;
		lastBlockedBannerKey: string;
		widgetShortcut: string;
	} = {
		settings: AdCheckShared.cloneDefaultSettings(),
		snapshot: createEmptySnapshot(),
		networkState: AdCheckShared.createEmptyTabState(),
		deadlineAt: null,
		root: null,
		shadowRoot: null,
		colorSchemeMedia: null,
		colorSchemeListener: null,
		pageThemeObserver: null,
		deadlineHandle: null,
		pollHandle: null,
		rowHints: {},
		lastRenderSignature: "",
		activeSiteOverride: null,
		siteOverrideObserver: null,
		pickerActive: false,
		pickerHoveredElement: null,
		pickerMoveHandler: null,
		pickerClickHandler: null,
		pickerKeyHandler: null,
		infoTooltipEl: null,
		infoTooltipTarget: null,
		infoTooltipRaf: null,
		infoTooltipHideTimeout: null,
		filterMode: "all",
		collapsedGroups: new Set<string>(),
		openDisclosures: new Set<string>(),
		copyFeedback: new Map<string, "copied" | "failed">(),
		installedBlockedRoutesCount: 0,
		lastBlockedBannerKey: "",
		widgetShortcut: "",
	};

	const copyPayloads = new Map<string, string>();
	const copyResetTimers = new Map<string, number>();

	if (!pageWindow.__ADCHECK_BOOTSTRAPPED__) {
		pageWindow.__ADCHECK_BOOTSTRAPPED__ = true;
		queueMicrotask(() => { void bootstrap(); });
	}

	async function bootstrap(): Promise<void> {
		let resolveReady: () => void = () => undefined;
		const ready = new Promise<void>((resolve) => {
			resolveReady = resolve;
		});

		chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
			if (message.type === "NETWORK_ACTIVITY_UPDATED") {
				void ready.then(() => syncNetworkAndRefresh(false));
			}

			if (message.type === "BLOCKED_ROUTES_UPDATED") {
				state.installedBlockedRoutesCount =
					typeof message.installedCount === "number" && message.installedCount > 0
						? message.installedCount
						: 0;
				renderWidget();
			}

			if (message.type === "START_SITE_PICKER") {
				void startSitePicker();
			}

			if (message.type === "CANCEL_SITE_PICKER") {
				stopSitePicker();
			}

			if (message.type === "TOGGLE_WIDGET") {
				void ready.then(() => {
					if (state.settings.enabled && !shouldIgnoreCurrentPage(state.settings)) {
						void persistCollapsedState(!state.settings.widgetCollapsed);
					}
				});
			}

			return undefined;
		});

		let collapsedGroupsUpdatedFromEvent = false;
		chrome.storage.onChanged.addListener((changes, areaName) => {
			if (areaName === "sync" && changes[AdCheckShared.STORAGE_KEY]) {
				const merged = AdCheckShared.mergeSettings(
					changes[AdCheckShared.STORAGE_KEY].newValue as Partial<Settings>,
				);
				void ready.then(() => applySettings(merged));
			}

			if (areaName === "local" && changes[AdCheckShared.SITE_OVERRIDE_STORAGE_KEY]) {
				void syncSiteOverride();
			}

			if (areaName === "local" && changes[AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY]) {
				collapsedGroupsUpdatedFromEvent = true;
				const nextGroups = AdCheckShared.normalizeCollapsedGroups(
					changes[AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY].newValue,
				);
				lastPersistedCollapsedGroupsGeneration = ++collapsedGroupsPersistGeneration;
				lastPersistedCollapsedGroups = [...nextGroups];
				state.collapsedGroups = new Set(nextGroups);
				renderWidget();
			}
		});

		await syncSiteOverride();
		const [settings, collapsedGroups] = await Promise.all([
			loadSettings(),
			loadCollapsedGroups(),
		]);
		if (!collapsedGroupsUpdatedFromEvent) {
			lastPersistedCollapsedGroups = [...collapsedGroups];
			state.collapsedGroups = new Set(collapsedGroups);
		}

		// The Navigation API also sees URL changes made by the page's History API.
		pageWindow.navigation?.addEventListener("currententrychange", () => {
			const shouldShow = state.settings.enabled && !shouldIgnoreCurrentPage(state.settings);
			if (shouldShow !== Boolean(state.root)) {
				void updateWidgetForCurrentPage();
			}
		});

		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "visible" && state.root && state.settings.enabled) {
				void refreshWidgetShortcut();
			}
		});

		await applySettings(settings);
		resolveReady();
	}

	let overrideGeneration = 0;
  let overrideSync = 0;
  let overrideError = "";
	let overrideNodes: Node[] = [];
	let overrideTarget: Element | null = null;
	async function syncSiteOverride(): Promise<void> {
		const generation = ++overrideSync;
		const overrides = await loadSiteOverrides();
		if (generation !== overrideSync) return;
		const nextOverride = AdCheckShared.findSiteOverrideForHostname(
			overrides,
			window.location.hostname,
		);

		if (!nextOverride || !nextOverride.enabled) {
			teardownSiteOverride();
			return;
		}

		if (JSON.stringify(nextOverride) === JSON.stringify(state.activeSiteOverride)) return;
		teardownSiteOverride();
		state.activeSiteOverride = nextOverride;
		applySiteOverrideSoon();
	}

	function applySiteOverrideSoon(): void {
		if (!state.activeSiteOverride) {
			return;
		}

		if (tryApplySiteOverride(state.activeSiteOverride)) {
			stopSiteOverrideObserver();
			return;
		}

		if (state.siteOverrideObserver) {
			return;
		}

		state.siteOverrideObserver = new MutationObserver(() => {
			if (!state.activeSiteOverride) {
				return;
			}

			if (tryApplySiteOverride(state.activeSiteOverride)) {
				stopSiteOverrideObserver();
			}
		});
		state.siteOverrideObserver.observe(document.documentElement, {
			childList: true,
			subtree: true,
		});
	}

	function tryApplySiteOverride(rule: SiteOverrideRule): boolean {
		try { return applySelectorOverride(rule); }
		catch (error) { overrideError = `Site override could not apply: ${String(error)}. Edit or re-pick its target in the popup.`; renderWidget(); return true; }
	}

	function applySelectorOverride(rule: SiteOverrideRule): boolean {
		const target = document.querySelector(rule.selector);
		if (!(target instanceof Element)) {
			return false;
		}

		if (overrideTarget === target && target.hasAttribute(APPLIED_OVERRIDE_ATTRIBUTE)) {
			return true;
		}

		const preparedOverride = buildInjectedNodes(rule.htmlSnippet);
		const collectNodes = (node: Node): Node[] => [node, ...Array.from(node.childNodes).flatMap(collectNodes)];
		overrideNodes = [...preparedOverride.nodes.flatMap(collectNodes), ...preparedOverride.scriptSteps.flatMap(step => step.kind === "external" ? [step.script] : [])];
		overrideTarget = target;
		if (preparedOverride.nodes.length > 0) {
			insertNodesAroundTarget(target, preparedOverride.nodes, rule.placement);
		}

		if (preparedOverride.scriptSteps.length > 0) {
			void executeOverrideScriptsInOrder(preparedOverride.scriptSteps, overrideGeneration).catch(error => console.warn("AdCheck override script failed:", error));
		}

		if (preparedOverride.nodes.length === 0 && preparedOverride.scriptSteps.length === 0) {
			return true;
		}

		target.setAttribute(APPLIED_OVERRIDE_ATTRIBUTE, `${rule.hostname}:${overrideGeneration}`);
		return true;
	}

	function buildInjectedNodes(htmlSnippet: string): PreparedSiteOverride {
		const template = document.createElement("template");
		template.innerHTML = htmlSnippet.trim();
		const preparedOverride: PreparedSiteOverride = {
			nodes: [],
			scriptSteps: [],
		};

		for (const node of Array.from(template.content.childNodes)) {
			const materializedNode = materializeNode(node, preparedOverride);
			if (materializedNode) {
				preparedOverride.nodes.push(materializedNode);
			}
		}

		return preparedOverride;
	}

	function materializeNode(node: Node, preparedOverride: PreparedSiteOverride): Node | null {
		if (node.nodeType === Node.TEXT_NODE) {
			return document.createTextNode(node.textContent ?? "");
		}

		if (node.nodeType !== Node.ELEMENT_NODE) {
			return null;
		}

		const source = node as HTMLElement;
		if (source.tagName.toLowerCase() === "script") {
			const sourceScript = source as HTMLScriptElement;
			const isClassicScript = isClassicJavaScriptType(sourceScript.type);
			if (!sourceScript.src) {
				const inlineCode = sourceScript.textContent?.trim() ?? "";
				if (inlineCode && isClassicScript) {
					preparedOverride.scriptSteps.push({
						kind: "inline",
						scriptCode: inlineCode,
					});
					return null;
				}
			}

			const script = document.createElement("script");
			for (const attribute of Array.from(source.attributes)) {
				script.setAttribute(attribute.name, attribute.value);
			}
			script.textContent = sourceScript.textContent;

			if (sourceScript.src) {
				if (!sourceScript.hasAttribute("async")) {
					script.async = false;
				}

				let settleLoadResult: (result: "loaded" | "failed") => void = () => undefined;
				const loadResult = new Promise<"loaded" | "failed">((resolve) => {
					settleLoadResult = resolve;
				});
				script.addEventListener("load", () => settleLoadResult("loaded"), { once: true });
				script.addEventListener("error", () => settleLoadResult("failed"), { once: true });

				const placeholder = document.createComment("adcheck-site-override-script");
				preparedOverride.scriptSteps.push({
					kind: "external",
					loadResult,
					placeholder,
					script,
					scriptUrl: sourceScript.src,
					scriptCredentials:
						sourceScript.crossOrigin === "use-credentials" ? "include" : "omit",
					waitForLoad:
						isClassicScript &&
						!sourceScript.hasAttribute("async") &&
						!sourceScript.hasAttribute("defer"),
					canUseFallback:
						isClassicScript &&
						!sourceScript.integrity &&
						!(window.location.protocol === "https:" && sourceScript.src.startsWith("http:")),
				});
				return placeholder;
			}

			return script;
		}

		const clone = document.createElement(source.tagName);
		for (const attribute of Array.from(source.attributes)) {
			clone.setAttribute(attribute.name, attribute.value);
		}
		clone.setAttribute(APPLIED_OVERRIDE_ATTRIBUTE, window.location.hostname.toLowerCase());
		for (const child of Array.from(source.childNodes)) {
			const materializedChild = materializeNode(child, preparedOverride);
			if (materializedChild) {
				clone.appendChild(materializedChild);
			}
		}
		return clone;
	}

	function isClassicJavaScriptType(type: string): boolean {
		const normalizedType = type.trim().toLowerCase();
		return (
			!normalizedType ||
			normalizedType === "text/javascript" ||
			normalizedType === "application/javascript" ||
			normalizedType === "text/ecmascript" ||
			normalizedType === "application/ecmascript"
		);
	}

	async function executeOverrideScriptsInOrder(scriptSteps: SiteOverrideScriptStep[], generation: number): Promise<void> {
		for (const scriptStep of scriptSteps) {
			if (generation !== overrideGeneration) return;
			if (scriptStep.kind === "inline") {
				await executeOverrideScript({ scriptCode: scriptStep.scriptCode });
				continue;
			}

			scriptStep.placeholder.replaceWith(scriptStep.script);
			const externalExecution = recoverFailedExternalScript(scriptStep, generation);
			if (scriptStep.waitForLoad) {
				await externalExecution;
			} else {
				void externalExecution.catch(error => console.warn("AdCheck external script failed:", error));
			}
		}
	}

	async function recoverFailedExternalScript(
		scriptStep: Extract<SiteOverrideScriptStep, { kind: "external" }>,
    generation: number,
	): Promise<void> {
		if ((await scriptStep.loadResult) === "loaded" || generation !== overrideGeneration) {
			return;
		}

		if (!scriptStep.canUseFallback) {
			console.warn(
				`AdCheck site override: ${scriptStep.scriptUrl} could not load. Module, integrity-protected, and mixed-content scripts cannot use the extension fallback.`,
			);
			return;
		}

		await executeOverrideScript({
			scriptCredentials: scriptStep.scriptCredentials,
			scriptUrl: scriptStep.scriptUrl,
		});
	}

	async function executeOverrideScript(payload: {
		scriptCode?: string;
		scriptCredentials?: RequestCredentials;
		scriptUrl?: string;
	}): Promise<void> {
		const response = await sendMessage<{ ok: boolean; error?: string }>({
			type: "EXECUTE_SITE_OVERRIDE_SCRIPT",
			...payload,
		});

		if (!response?.ok) {
			console.warn(
				`AdCheck site override: ${response?.error ?? "The script could not be executed."}`,
			);
		}
	}

	function insertNodesAroundTarget(
		target: Element,
		nodes: Node[],
		placement: AdCheckShared.SiteOverridePlacement,
	): void {
		if (placement === "beforebegin" || placement === "afterend") {
			const parent = target.parentNode;
			if (!parent) {
				return;
			}

			if (placement === "beforebegin") {
				for (const node of nodes) {
					parent.insertBefore(node, target);
				}
				return;
			}

			let reference: ChildNode | null = target.nextSibling;
			for (const node of nodes) {
				parent.insertBefore(node, reference);
			}
			return;
		}

		if (placement === "afterbegin") {
			let reference: ChildNode | null = target.firstChild;
			for (const node of nodes) {
				target.insertBefore(node, reference);
			}
			return;
		}

		for (const node of nodes) {
			target.appendChild(node);
		}
	}

	function teardownSiteOverride(): void {
    overrideGeneration++;
		for (const node of overrideNodes) node.parentNode?.removeChild(node);
		overrideNodes = [];
		overrideTarget?.removeAttribute(APPLIED_OVERRIDE_ATTRIBUTE);
		overrideTarget = null;
		overrideError = "";
		state.activeSiteOverride = null;
		stopSiteOverrideObserver();
	}

	function stopSiteOverrideObserver(): void {
		state.siteOverrideObserver?.disconnect();
		state.siteOverrideObserver = null;
	}

	async function startSitePicker(): Promise<void> {
		stopSitePicker();
		state.pickerActive = true;
		ensurePickerOverlay();

		state.pickerMoveHandler = (event: MouseEvent) => {
			const candidate = findPickableElement(event.target);
			if (!candidate) {
				return;
			}

			state.pickerHoveredElement = candidate;
			updatePickerOverlay(candidate);
		};

		state.pickerClickHandler = (event: MouseEvent) => {
			const candidate = findPickableElement(event.target);
			if (!candidate) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			void persistPickedSelection(candidate);
			stopSitePicker();
		};

		state.pickerKeyHandler = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				stopSitePicker();
			}
		};

		document.addEventListener("mousemove", state.pickerMoveHandler, true);
		document.addEventListener("click", state.pickerClickHandler, true);
		document.addEventListener("keydown", state.pickerKeyHandler, true);
	}

	function stopSitePicker(): void {
		if (state.pickerMoveHandler) {
			document.removeEventListener("mousemove", state.pickerMoveHandler, true);
		}
		if (state.pickerClickHandler) {
			document.removeEventListener("click", state.pickerClickHandler, true);
		}
		if (state.pickerKeyHandler) {
			document.removeEventListener("keydown", state.pickerKeyHandler, true);
		}

		state.pickerActive = false;
		state.pickerHoveredElement = null;
		state.pickerMoveHandler = null;
		state.pickerClickHandler = null;
		state.pickerKeyHandler = null;
		removePickerOverlay();
	}

	function ensurePickerOverlay(): void {
		if (document.getElementById(PICKER_OVERLAY_ID)) {
			return;
		}

		const overlay = document.createElement("div");
		overlay.id = PICKER_OVERLAY_ID;
		overlay.setAttribute(
			"style",
			[
				"position:fixed",
				"left:0",
				"top:0",
				"width:0",
				"height:0",
				"pointer-events:none",
				"border:2px solid #c0392b",
				"background:rgba(192, 57, 43, 0.12)",
				"z-index:2147483646",
				"box-sizing:border-box",
			].join(";"),
		);

		const label = document.createElement("div");
		label.id = PICKER_LABEL_ID;
		label.setAttribute(
			"style",
			[
				"position:absolute",
				"top:-28px",
				"left:0",
				"padding:4px 8px",
				"border-radius:999px",
				"background:#c0392b",
				"color:#fff",
				"font:12px/1.2 sans-serif",
				"white-space:nowrap",
			].join(";"),
		);
		overlay.appendChild(label);
		document.documentElement.appendChild(overlay);
	}

	function updatePickerOverlay(element: Element): void {
		const overlay = document.getElementById(PICKER_OVERLAY_ID) as HTMLDivElement | null;
		const label = document.getElementById(PICKER_LABEL_ID) as HTMLDivElement | null;
		if (!overlay || !label) {
			return;
		}

		const rect = element.getBoundingClientRect();
		overlay.style.left = `${rect.left}px`;
		overlay.style.top = `${rect.top}px`;
		overlay.style.width = `${rect.width}px`;
		overlay.style.height = `${rect.height}px`;
		label.textContent = `${element.tagName.toLowerCase()} ${Math.round(rect.width)}x${Math.round(rect.height)}`;
	}

	function removePickerOverlay(): void {
		document.getElementById(PICKER_OVERLAY_ID)?.remove();
	}

	function findPickableElement(candidate: EventTarget | null): Element | null {
		if (!(candidate instanceof Element)) {
			return null;
		}

		if (candidate.closest(`#${ROOT_ID}`) || candidate.closest(`#${PICKER_OVERLAY_ID}`)) {
			return null;
		}

		return candidate;
	}

	async function persistPickedSelection(element: Element): Promise<void> {
		const selector = buildSelector(element);
		const rect = element.getBoundingClientRect();
		const selection: SitePickerSelection = {
			hostname: window.location.hostname.toLowerCase(),
			selector,
			tagName: element.tagName.toLowerCase(),
			dimensionsLabel: `${Math.round(rect.width)} x ${Math.round(rect.height)}`,
			updatedAt: Date.now(),
		};

		await chrome.storage.local.set({
			[AdCheckShared.sitePickSelectionStorageKey(selection.hostname)]: selection,
		});
	}

	async function applySettings(nextSettings: Settings): Promise<void> {
		lastPersistedGeneration = ++collapsedPersistGeneration;
		lastPersistedCollapsed = nextSettings.widgetCollapsed;
		state.settings = nextSettings;
		await updateWidgetForCurrentPage();
	}

	async function updateWidgetForCurrentPage(): Promise<void> {
		checkGeneration++;
		if (!state.settings.enabled || shouldIgnoreCurrentPage(state.settings)) {
			teardownWidget();
			await updateActionSuccessState(false);
			return;
		}

		ensureWidget();
		void refreshInstalledBlockedRoutesCount();
		void refreshWidgetShortcut();
		await runChecks(true);
	}

	async function refreshWidgetShortcut(): Promise<void> {
		const response = await sendMessage<{ ok?: boolean; shortcut?: string }>({
			type: "GET_WIDGET_SHORTCUT",
		});
		if (response?.ok && typeof response.shortcut === "string") {
			const nextShortcut = response.shortcut.trim();
			if (state.widgetShortcut !== nextShortcut) {
				state.widgetShortcut = nextShortcut;
				renderWidget();
			}
		}
	}

	async function refreshInstalledBlockedRoutesCount(): Promise<void> {
		if (!state.settings.enabled || shouldIgnoreCurrentPage(state.settings)) {
			if (state.installedBlockedRoutesCount !== 0) {
				state.installedBlockedRoutesCount = 0;
				renderWidget();
			}
			return;
		}

		const response = await sendMessage<{ ok?: boolean; installedCount?: number }>({
			type: "GET_TAB_BLOCKED_ROUTES_COUNT",
		});
		if (response && typeof response.installedCount === "number") {
			const nextCount = Math.max(0, response.installedCount);
			if (state.installedBlockedRoutesCount !== nextCount) {
				state.installedBlockedRoutesCount = nextCount;
				renderWidget();
			}
		}
	}

  let checkGeneration = 0;
  let checkRunning = false;
  let checkQueued = false;
  let resetQueued = false;
  async function runChecks(resetDeadline: boolean): Promise<void> {
    if (resetDeadline) checkGeneration++;
    checkQueued = true;
    resetQueued ||= resetDeadline;
    if (checkRunning) return;
    checkRunning = true;
    try {
      while (checkQueued) {
        checkQueued = false;
        const reset = resetQueued;
        resetQueued = false;
        if (!state.settings.enabled || shouldIgnoreCurrentPage(state.settings)) continue;
        const generation = checkGeneration;
        if (reset) {
          stopPolling();
          state.deadlineAt = Date.now() + AdCheckShared.DEFAULT_WAIT_MS;
          scheduleDeadlineRender();
        }
        const network = await getNetworkState(reset ? "REFRESH_TAB_NETWORK_STATE" : "GET_TAB_NETWORK_STATE");
        if (generation !== checkGeneration) continue;
        state.networkState = network;
        const snapshot = buildSnapshot();
        snapshot.windowGlobals = await buildWindowGlobalResults(snapshot);
        if (generation !== checkGeneration) continue;
        state.snapshot = snapshot;
        renderWidget();
        syncPollingState();
      }
    } finally { checkRunning = false; }
  }

  async function syncNetworkAndRefresh(resetDeadline: boolean): Promise<void> {
    await runChecks(resetDeadline);
  }

	function buildSnapshot(): PageCheckSnapshot {
		return {
			bundles: buildBundleResults(),
			classNames: buildClassResults(),
			domIds: buildDomResults(),
			attributes: buildAttributeResults(),
			cookies: buildCookieResults(),
			localStorageKeys: buildLocalStorageResults(),
			windowGlobals: [],
			lastRunAt: Date.now(),
		};
	}

	let userScriptsAvailable = false;
	async function buildWindowGlobalResults(snapshot: PageCheckSnapshot): Promise<WindowGlobalCheckResult[]> {
		const entries = state.settings.windowGlobals;
		if (entries.length === 0) {
			return [];
		}

    // Access can only be granted by reloading the extension, which also replaces this
    // content script, so a positive answer is safe to cache for the page's lifetime.
    const capability = userScriptsAvailable ? {status: {available: true} as AdCheckShared.UserScriptStatus}
      : await sendMessage<{status?: AdCheckShared.UserScriptStatus}>({type: "GET_USER_SCRIPT_STATUS"});
    if (capability?.status?.available) userScriptsAvailable = true;
    if (!capability?.status?.available) return entries.map(entry => ({
      key: `windowGlobal:${entry.path}`, label: entry.label || entry.path, status: "fail",
      explanation: HELP_COPY.windowGlobals, detail: capability?.status?.message || "Window global inspection needs Allow User Scripts in Chrome extension details. Reload AdCheck after enabling it.",
      path: entry.path, rawValue: "", valueType: "error", isLargeObject: false
    }));
		const results: WindowGlobalCheckResult[] = [];
		const pathsToRead: string[] = [];
		const pendingIndices: number[] = [];

		for (let i = 0; i < entries.length; i++) {
			const entry = entries[i];

			if (entry.awaitBundle) {
				const bundlePassed = snapshot.bundles.some(
					(bundle) =>
						bundle.label.toLowerCase() === entry.awaitBundle.toLowerCase() &&
						bundle.status === "pass",
				);

				if (!bundlePassed) {
					results.push({
						key: `windowGlobal:${entry.path}`,
						label: entry.label || entry.path,
						status: "pending",
						explanation: HELP_COPY.windowGlobals,
						detail: `Waiting for bundle "${entry.awaitBundle}" to load before reading this value.`,
						path: entry.path,
						rawValue: "",
						valueType: "pending",
						isLargeObject: false,
					});
					continue;
				}
			}

			pathsToRead.push(entry.path);
			pendingIndices.push(i);
			results.push(null as unknown as WindowGlobalCheckResult);
		}

		if (pathsToRead.length > 0) {
			const response = await sendMessage<{
				ok: boolean;
				results?: AdCheckShared.WindowGlobalReadResult[];
				error?: string;
			}>({
				type: "READ_WINDOW_GLOBALS",
				windowGlobalPaths: pathsToRead,
			});

			const readResults = response?.results ?? [];

			for (let j = 0; j < pendingIndices.length; j++) {
				const entryIndex = pendingIndices[j];
				const entry = entries[entryIndex];
				const read = readResults[j];

				if (!read || read.error) {
					results[entryIndex] = {
						key: `windowGlobal:${entry.path}`,
						label: entry.label || entry.path,
						status: hasTimedOut() ? "fail" : "pending",
						explanation: HELP_COPY.windowGlobals,
						detail: read?.error ?? "Could not read this window property.",
						failureMessage: hasTimedOut()
							? (read?.error ?? "Failed to read window property.")
							: undefined,
						path: entry.path,
						rawValue: "",
						valueType: "error",
						isLargeObject: false,
					};
					continue;
				}

				if (read.type === "undefined" || read.type === "null") {
					results[entryIndex] = {
						key: `windowGlobal:${entry.path}`,
						label: entry.label || entry.path,
						status: hasTimedOut() ? "fail" : "pending",
						explanation: HELP_COPY.windowGlobals,
						detail: hasTimedOut()
							? `Value is ${read.type}. The property may not exist or has not been set yet.`
							: `Value is currently ${read.type}. Waiting to see if it gets set.`,
						failureMessage: hasTimedOut()
							? `Value is ${read.type} — property not found on window.`
							: undefined,
						path: entry.path,
						rawValue: read.type,
						valueType: read.type,
						isLargeObject: false,
					};
					continue;
				}

				const isLarge = read.value.length > 120;
				results[entryIndex] = {
					key: `windowGlobal:${entry.path}`,
					label: entry.label || entry.path,
					status: "pass",
					explanation: HELP_COPY.windowGlobals,
					detail: read.value,
					detailIsHtml: true,
					path: entry.path,
					rawValue: read.value,
					valueType: read.type,
					isLargeObject: isLarge,
				};
			}
		}

		return results.filter(Boolean);
	}

	function buildBundleResults(): BundleCheckResult[] {
    const performanceEntries = typeof performance !== "undefined" && typeof performance.getEntriesByType === "function"
      ? performance.getEntriesByType("resource") as PerformanceResourceTiming[]
      : [];
    return state.settings.bundles.map((bundleName) => {
      // Always re-match live: recorded matchedChecks reflect the bundle list at request
      // time (and include query-aware url: matches), but edited names must still match.
      const matches = (entry: AdCheckShared.ActiveNetworkRequest) => entry.resourceType === "script" &&
        (entry.matchedChecks?.includes(bundleName) || AdCheckShared.matchesBundle(bundleName, entry.url, entry.resourceType));
      const matchingHistory = state.networkState.history.filter(matches);
      const matchingCompletedEntries = matchingHistory.filter(entry => entry.status === "completed" && entry.statusCode !== undefined && entry.statusCode >= 200 && entry.statusCode < 400);
      const matchingErrorEntries = matchingHistory.filter(entry => entry.status === "error" || (entry.statusCode ?? 0) >= 400);
      const matchingActiveEntries = state.networkState.activeRequests.filter(matches);

      // Reconcile Resource Timing with finished tracked network requests so scripts
      // loaded before AdCheck started tracking are still counted without double-counting.
      // Resource Timing only records finished responses, so in-flight requests are never
      // subtracted from timing entries, and entries are matched by URL and status bucket.
      const historyBucketsByUrl = new Map<string, { pass: number; fail: number; error: number }>();
      for (const entry of matchingHistory) {
        const redacted = AdCheckShared.redactRequestUrl(entry.url) || entry.url;
        if (!redacted) continue;
        const bucket = historyBucketsByUrl.get(redacted) ?? { pass: 0, fail: 0, error: 0 };
        if (entry.status === "completed" && entry.statusCode !== undefined && entry.statusCode >= 200 && entry.statusCode < 400) {
          bucket.pass++;
        } else if (entry.status === "completed" && (entry.statusCode ?? 0) >= 400) {
          bucket.fail++;
        } else if (entry.status === "error") {
          bucket.error++;
        }
        historyBucketsByUrl.set(redacted, bucket);
      }
      const matchingPerfEntries = performanceEntries.filter(entry =>
        entry.initiatorType === "script" && AdCheckShared.matchesBundle(bundleName, entry.name, "script"));
      const extraPerfEntries: { entry: PerformanceResourceTiming; url: string; statusCode: number; loadTimeMs: number }[] = [];
      const opaquePerfCandidates: { entry: PerformanceResourceTiming; url: string; statusCode: number; loadTimeMs: number }[] = [];
      // Pass 1: pair known HTTP status buckets first so an opaque timing entry
      // cannot consume a tracked 2xx/3xx match before a known 200 timing entry.
      for (const entry of matchingPerfEntries) {
        const url = AdCheckShared.redactRequestUrl(entry.name) || entry.name;
        const statusCode = entry.responseStatus ?? 0;
        const bucket = historyBucketsByUrl.get(url);
        if (statusCode >= 200 && statusCode < 400) {
          if (bucket && bucket.pass > 0) {
            bucket.pass--;
            continue;
          }
          extraPerfEntries.push({ entry, url, statusCode, loadTimeMs: Math.round(entry.duration) });
        } else if (statusCode >= 400) {
          if (bucket && bucket.fail > 0) {
            bucket.fail--;
            continue;
          }
          extraPerfEntries.push({ entry, url, statusCode, loadTimeMs: Math.round(entry.duration) });
        } else {
          opaquePerfCandidates.push({ entry, url, statusCode, loadTimeMs: Math.round(entry.duration) });
        }
      }
      // Pass 2: reconcile opaque (status 0) entries against any remaining unmatched history
      // (including tracked transport errors that produced a status-0 timing entry).
      for (const item of opaquePerfCandidates) {
        const bucket = historyBucketsByUrl.get(item.url);
        if (bucket && bucket.pass > 0) {
          bucket.pass--;
          continue;
        }
        if (bucket && bucket.fail > 0) {
          bucket.fail--;
          continue;
        }
        if (bucket && bucket.error > 0) {
          bucket.error--;
          continue;
        }
        extraPerfEntries.push(item);
      }

      // If an in-flight snapshot entry finished right before Resource Timing was sampled,
      // deduplicate it against its matching timing entry (by URL + start timestamp) so a
      // single attempt is not counted twice.
      const perfTimeOrigin =
        typeof performance !== "undefined" && typeof performance.timeOrigin === "number"
          ? performance.timeOrigin
          : null;
      const unmatchedActiveEntries = matchingActiveEntries.filter((active) => {
        if (perfTimeOrigin === null) {
          return true;
        }
        const activeUrl = AdCheckShared.redactRequestUrl(active.url) || active.url;
        return !extraPerfEntries.some((item) => {
          if (item.url !== activeUrl || typeof item.entry.startTime !== "number") {
            return false;
          }
          const perfStartedAt = perfTimeOrigin + item.entry.startTime;
          return Math.abs(perfStartedAt - active.startedAt) <= 1000;
        });
      });

      const extraPerfConfirmedPass = extraPerfEntries.filter(item => item.statusCode >= 200 && item.statusCode < 400);
      const extraPerfConfirmedFail = extraPerfEntries.filter(item => item.statusCode >= 400);
      const extraPerfOpaque = extraPerfEntries.filter(item => item.statusCode === 0);

      // Count repeated loads and requests per redacted URL so broad patterns matching
      // distinct files don't falsely report duplicate installation of one file.
      const requestCountsByUrl = new Map<string, number>();
      const confirmedLoadCountsByUrl = new Map<string, number>();
      const recordRequest = (rawUrl: string) => {
        const url = AdCheckShared.redactRequestUrl(rawUrl) || rawUrl;
        if (url) {
          requestCountsByUrl.set(url, (requestCountsByUrl.get(url) ?? 0) + 1);
        }
      };
      const recordConfirmedLoad = (rawUrl: string) => {
        const url = AdCheckShared.redactRequestUrl(rawUrl) || rawUrl;
        if (url) {
          confirmedLoadCountsByUrl.set(url, (confirmedLoadCountsByUrl.get(url) ?? 0) + 1);
        }
      };

      for (const entry of matchingHistory) recordRequest(entry.url);
      for (const entry of unmatchedActiveEntries) recordRequest(entry.url);
      for (const item of extraPerfEntries) recordRequest(item.url);

      for (const entry of matchingCompletedEntries) recordConfirmedLoad(entry.url);
      for (const item of extraPerfConfirmedPass) recordConfirmedLoad(item.url);

      const matchedUrls = Array.from(requestCountsByUrl.keys());
      const maxSameUrlLoads = confirmedLoadCountsByUrl.size > 0
        ? Math.max(...confirmedLoadCountsByUrl.values())
        : 0;
      const maxSameUrlRequests = requestCountsByUrl.size > 0
        ? Math.max(...requestCountsByUrl.values())
        : 0;

      const matchingCompleted = matchingCompletedEntries[0];
      const matchingActive = matchingActiveEntries[0];
      const matchingError = matchingErrorEntries[0];

      if (matchingCompleted) {
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "pass",
          explanation: HELP_COPY.bundles,
          detail: `Loaded in ${matchingCompleted.loadTimeMs ?? "?"} ms (HTTP ${matchingCompleted.statusCode}) from ${truncate(matchingCompleted.url, 72)}.`,
          matchedUrl: matchingCompleted.url,
          matchedUrls,
          loadTimeMs: matchingCompleted.loadTimeMs,
          loadCount: maxSameUrlLoads,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

      if (extraPerfConfirmedPass.length > 0) {
        const firstPass = extraPerfConfirmedPass[0];
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "pass",
          explanation: HELP_COPY.bundles,
          detail: `Loaded in ${firstPass.loadTimeMs} ms (HTTP ${firstPass.statusCode}) from ${truncate(firstPass.url, 72)}. Found in the page's own resource list; reload the page for full request details.`,
          matchedUrl: firstPass.url,
          matchedUrls,
          loadTimeMs: firstPass.loadTimeMs,
          loadCount: maxSameUrlLoads,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

      if (matchingActive) {
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "pending",
          explanation: HELP_COPY.bundles,
          detail: "We can see the script request in flight and are waiting for it to finish.",
          matchedUrl: matchingActive.url || undefined,
          matchedUrls,
          loadCount: maxSameUrlLoads,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

      if (matchingError) {
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "fail",
          explanation: HELP_COPY.bundles,
          detail: `Request failed${matchingError.statusCode ? ` with HTTP ${matchingError.statusCode}` : ""}${matchingError.error ? ` (${matchingError.error})` : ""} after ${matchingError.loadTimeMs ?? "?"} ms: ${truncate(matchingError.url, 72)}.`,
          failureMessage: "Bundle request failed before the script finished loading.",
          matchedUrl: matchingError.url || undefined,
          matchedUrls,
          loadCount: maxSameUrlLoads,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

      if (extraPerfConfirmedFail.length > 0) {
        const firstFail = extraPerfConfirmedFail[0];
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "fail",
          explanation: HELP_COPY.bundles,
          detail: `Request failed with HTTP ${firstFail.statusCode} after ${firstFail.loadTimeMs} ms: ${truncate(firstFail.url, 72)}.`,
          failureMessage: "Bundle request failed before the script finished loading.",
          matchedUrl: firstFail.url,
          matchedUrls,
          loadCount: maxSameUrlLoads,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

      if (extraPerfOpaque.length > 0) {
        const firstOpaque = extraPerfOpaque[0];
        return {
          key: `bundle:${bundleName}`,
          label: bundleName,
          status: "pass",
          explanation: HELP_COPY.bundles,
          detail: `Loaded in ${firstOpaque.loadTimeMs} ms from ${truncate(firstOpaque.url, 72)}. Found in the page's own resource list; reload the page for full request details.`,
          matchedUrl: firstOpaque.url,
          matchedUrls,
          loadTimeMs: firstOpaque.loadTimeMs,
          loadCount: 0,
          requestCount: maxSameUrlRequests,
          duplicateUrlCount: matchedUrls.length,
        };
      }

			return {
				key: `bundle:${bundleName}`,
				label: bundleName,
				status: hasTimedOut() ? "fail" : "pending",
				explanation: HELP_COPY.bundles,
				detail: hasTimedOut()
					? "Bundle not found in this page's network requests."
					: "Still watching the page for this script request.",
				failureMessage: hasTimedOut()
					? "Bundle not found - the ad script may not be installed on this page."
					: undefined,
			};
		});
	}

	function buildClassResults(): CheckResultBase[] {
		return state.settings.classNames.map((className) => {
			const count = document.getElementsByClassName(className).length;
			const status = count > 0 ? "pass" : pendingOrFailedStatus();
			return {
				key: `class:${className}`,
				label: className,
				status,
				explanation: HELP_COPY.classNames,
				detail:
					count > 0
						? `Found ${count} matching element${count === 1 ? "" : "s"} on the page.`
						: status === "pending"
							? "Still scanning for this class name."
							: "Class name not found anywhere in the page DOM.",
				failureMessage:
					status === "fail"
						? "Class name not found - the expected ad markup may not have rendered."
						: undefined,
			};
		});
	}

	function buildDomResults(): DomCheckResult[] {
		return state.settings.domIds.map((domId) => {
			const found = Boolean(document.getElementById(domId));
			const status = found ? "pass" : pendingOrFailedStatus();
			return {
				key: `dom:${domId}`,
				label: domId,
				status,
				explanation: HELP_COPY.domIds,
				detail: found
					? "Element found. Click this row to jump to it on the page."
					: status === "pending"
						? "Still checking whether this page element appears."
						: "Element ID not found in the current page.",
				failureMessage: status === "fail" ? "Element not found on this page." : undefined,
				targetId: domId,
				found,
			};
		});
	}

	function buildAttributeResults(): AttributeCheckResult[] {
		return state.settings.attributes.map((attributeName) => {
			const values = collectAttributeValues(attributeName);
			const status = values.length > 0 ? "pass" : pendingOrFailedStatus();
			const detail =
				values.length > 0
					? values.map((valueSummary) => valueSummary.value).join(", ")
					: status === "pending"
						? "Still scanning the page for this attribute."
						: "Attribute not found.";

			return {
				key: `attribute:${attributeName}`,
				label: AdCheckShared.getDisplayName(state.settings, "attributes", attributeName),
				sourceName: attributeName,
				status,
				explanation: HELP_COPY.attributes,
				detail,
				failureMessage: status === "fail" ? "Attribute not found." : undefined,
				attributeName,
				values,
			};
		});
	}

	function buildCookieResults(): StorageCheckResult[] {
		const cookies = parseCookies();

		return state.settings.cookies.map((cookieName) => {
			const value = cookies.get(cookieName);
			const status = value !== undefined ? "pass" : pendingOrFailedStatus();
			return {
				key: `cookie:${cookieName}`,
				label: AdCheckShared.getDisplayName(state.settings, "cookies", cookieName),
				sourceName: cookieName,
				status,
				explanation: HELP_COPY.cookies,
				detail:
					value !== undefined
						? `Cookie available: "${truncate(value, 54)}".`
						: status === "pending"
							? "Still waiting to see whether this cookie appears."
							: "Cookie not found.",
				failureMessage:
					status === "fail"
						? "Cookie not found - the page may be missing required ad identity data."
						: undefined,
				storageKind: "cookie",
				valuePreview: value,
			};
		});
	}

	function buildLocalStorageResults(): StorageCheckResult[] {
		return state.settings.localStorageKeys.map((storageKey) => {
			let value: string | null = null;

			try {
				value = window.localStorage.getItem(storageKey);
			} catch {
				value = null;
			}

			const status = value !== null ? "pass" : pendingOrFailedStatus();
			return {
				key: `localStorage:${storageKey}`,
				label: AdCheckShared.getDisplayName(state.settings, "localStorageKeys", storageKey),
				sourceName: storageKey,
				status,
				explanation: HELP_COPY.localStorageKeys,
				detail:
					value !== null
						? `Stored value: "${truncate(value, 54)}".`
						: status === "pending"
							? "Still checking page storage for this key."
							: "Local storage key not found.",
				failureMessage:
					status === "fail"
						? "Local storage key not found - the page may not have saved the expected ad state."
						: undefined,
				storageKind: "localStorage",
				valuePreview: value ?? undefined,
			};
		});
	}

	function attachWidgetStyles(shadow: ShadowRoot): void {
		const css = typeof AdCheckShared.WIDGET_CSS === "string" ? AdCheckShared.WIDGET_CSS : "";
		if (!css) {
			return;
		}

		try {
			if (typeof CSSStyleSheet !== "undefined" && "adoptedStyleSheets" in shadow) {
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(css);
				shadow.adoptedStyleSheets = [sheet];
				return;
			}
		} catch {
			// Fall back to a <style> tag inside the shadow root if adoptedStyleSheets is unavailable.
		}

		const style = document.createElement("style");
		style.textContent = css;
		shadow.appendChild(style);
	}

	function parseColorLuminance(color: string): number | null {
		const match = color.match(/rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)/i);
		if (!match) {
			return null;
		}

		const alpha = match[4] !== undefined ? Number.parseFloat(match[4]) : 1;
		if (!Number.isFinite(alpha) || alpha < 0.5) {
			return null;
		}

		const red = Number.parseFloat(match[1]);
		const green = Number.parseFloat(match[2]);
		const blue = Number.parseFloat(match[3]);
		return (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
	}

	function isPageDarkBackground(): boolean {
		if (typeof window.getComputedStyle !== "function") {
			return false;
		}

		const candidates: (Element | null | undefined)[] = [document.body, document.documentElement];
		for (const candidate of candidates) {
			if (!candidate) {
				continue;
			}
			try {
				const computed = window.getComputedStyle(candidate);
				const luminance = parseColorLuminance(computed.backgroundColor);
				if (luminance !== null) {
					return luminance < 0.45;
				}
				if (computed.colorScheme === "dark") {
					return true;
				}
			} catch {
				// Ignore inaccessible computed styles.
			}
		}

		return false;
	}

	function resolveWidgetTheme(preference: AdCheckShared.WidgetTheme): "light" | "dark" {
		if (preference === "light" || preference === "dark") {
			return preference;
		}

		if (isPageDarkBackground()) {
			return "dark";
		}

		if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
			return "dark";
		}

		return "light";
	}

	function nextWidgetTheme(current: AdCheckShared.WidgetTheme): AdCheckShared.WidgetTheme {
		if (current === "auto") {
			return "dark";
		}
		if (current === "dark") {
			return "light";
		}
		return "auto";
	}

	function getThemeButtonMeta(preference: AdCheckShared.WidgetTheme, resolved: "light" | "dark"): {
		icon: string;
		label: string;
	} {
		if (preference === "dark") {
			return { icon: "☾", label: "Theme: Dark (click to switch to Light)" };
		}
		if (preference === "light") {
			return { icon: "☀", label: "Theme: Light (click to switch to Auto)" };
		}
		return {
			icon: "◐",
			label: `Theme: Auto (${resolved === "dark" ? "Dark" : "Light"} — click to switch to Dark)`,
		};
	}

	function syncWidgetThemeDisplay(): void {
		if (!state.root || !state.shadowRoot) {
			return;
		}

		const resolvedTheme = resolveWidgetTheme(state.settings.widgetTheme);
		state.root.dataset.theme = resolvedTheme;
		const themeButton = state.shadowRoot.querySelector<HTMLButtonElement>("#adcheckThemeToggleButton");
		if (themeButton) {
			const meta = getThemeButtonMeta(state.settings.widgetTheme, resolvedTheme);
			themeButton.textContent = meta.icon;
			themeButton.title = meta.label;
			themeButton.setAttribute("aria-label", meta.label);
		}
	}

	function bindColorSchemeListener(): void {
		unbindColorSchemeListener();
		if (typeof window.matchMedia === "function") {
			const media = window.matchMedia("(prefers-color-scheme: dark)");
			const listener = () => {
				if (state.settings.widgetTheme === "auto") {
					syncWidgetThemeDisplay();
				}
			};

			if (typeof media.addEventListener === "function") {
				media.addEventListener("change", listener);
				state.colorSchemeMedia = media;
				state.colorSchemeListener = listener;
			}
		}

		if (typeof MutationObserver !== "undefined") {
			const observer = new MutationObserver(() => {
				if (state.settings.widgetTheme === "auto") {
					syncWidgetThemeDisplay();
				}
			});
			const options: MutationObserverInit = {
				attributes: true,
				attributeFilter: ["class", "style", "data-theme", "data-color-scheme"],
			};
			if (document.documentElement) {
				observer.observe(document.documentElement, options);
			}
			if (document.body) {
				observer.observe(document.body, options);
			}
			state.pageThemeObserver = observer;
		}
	}

	function unbindColorSchemeListener(): void {
		if (state.colorSchemeMedia && state.colorSchemeListener && typeof state.colorSchemeMedia.removeEventListener === "function") {
			state.colorSchemeMedia.removeEventListener("change", state.colorSchemeListener);
		}
		state.colorSchemeMedia = null;
		state.colorSchemeListener = null;
		state.pageThemeObserver?.disconnect();
		state.pageThemeObserver = null;
	}

	function ensureWidget(): void {
		if (state.root && state.shadowRoot) {
			return;
		}

		const host = document.createElement("div");
		host.id = ROOT_ID;
		host.style.setProperty("position", "fixed", "important");
		const shadow = host.attachShadow({ mode: "open" });
		attachWidgetStyles(shadow);

		const container = document.createElement("div");
		container.innerHTML = `
      <div class="adcheck-widget">
        <button class="adcheck-pull-tab" id="adcheckToggleTab" type="button" aria-label="Show or hide AdCheck" title="Show or hide AdCheck">
          <span>Open</span>
        </button>
        <div class="adcheck-widget-shell">
          <header class="adcheck-widget-header">
            <div class="adcheck-widget-header-top">
              <div class="adcheck-widget-header-left">
                <p class="adcheck-widget-kicker">Publisher page review</p>
                <div class="adcheck-widget-title-row">
                  <h2 class="adcheck-widget-title">AdCheck</h2>
                  <span class="adcheck-badge" id="adcheckStatusBadge">0/0 clear</span>
                </div>
              </div>
              <div class="adcheck-widget-actions">
                <button
                  class="adcheck-refresh-btn adcheck-theme-toggle-btn"
                  id="adcheckThemeToggleButton"
                  type="button"
                  aria-label="Switch widget theme"
                  title="Theme: Auto"
                >
                  ◐
                </button>
                <button
                  class="adcheck-refresh-btn adcheck-side-toggle-btn"
                  id="adcheckSideToggleButton"
                  type="button"
                  aria-label="Move AdCheck to the other side"
                  title="Move AdCheck to the other side"
                >
                  ↔
                </button>
                <button class="adcheck-refresh-btn" id="adcheckRefreshButton" type="button" aria-label="Refresh checks" title="Refresh checks">&#8635;</button>
              </div>
            </div>
            <div class="adcheck-widget-header-bar">
              <div class="adcheck-filter-pills" id="adcheckFilterPills" role="group" aria-label="Filter checks">
                <button class="adcheck-filter-pill is-active" type="button" data-filter-mode="all" aria-pressed="true">All</button>
                <button class="adcheck-filter-pill" type="button" data-filter-mode="failed" aria-pressed="false">Failed</button>
              </div>
              <div class="adcheck-blocked-banner is-hidden" id="adcheckBlockedBanner" role="status"></div>
            </div>
          </header>
          <div class="adcheck-group-list" id="adcheckResults"></div>
        </div>
      </div>
      <div class="adcheck-info-tooltip-layer" id="adcheckInfoTooltip" aria-hidden="true"></div>
    `;

		while (container.firstChild) {
			shadow.appendChild(container.firstChild);
		}

		document.documentElement.appendChild(host);
		state.root = host;
		state.shadowRoot = shadow;
		state.infoTooltipEl = ensureInfoTooltipLayer();
		bindColorSchemeListener();
		bindWidgetEvents();
		renderWidget();
	}

	function teardownWidget(): void {
		stopSitePicker();
		unbindColorSchemeListener();

		if (state.deadlineHandle) {
			window.clearTimeout(state.deadlineHandle);
			state.deadlineHandle = null;
		}

		stopPolling();

		state.rowHints = {};
		state.snapshot = createEmptySnapshot();
		state.lastRenderSignature = "";
		state.deadlineAt = null;
		state.filterMode = "all";
		state.openDisclosures.clear();
		state.copyFeedback.clear();
		state.installedBlockedRoutesCount = 0;
		state.lastBlockedBannerKey = "";
		state.widgetShortcut = "";
		for (const timer of copyResetTimers.values()) {
			window.clearTimeout(timer);
		}
		copyResetTimers.clear();
		copyPayloads.clear();
		hideInfoTooltip();
		window.removeEventListener("scroll", scheduleInfoTooltipReposition, true);
		window.removeEventListener("resize", scheduleInfoTooltipReposition);

		if (state.root) {
			state.root.remove();
			state.root = null;
		}

		state.shadowRoot = null;
		state.infoTooltipEl = null;
	}

	function syncPollingState(): void {
		if (!state.settings.enabled) {
			stopPolling();
			return;
		}

		if (!hasPendingChecks()) {
			stopPolling();
			return;
		}

		if (state.pollHandle) {
			return;
		}

		state.pollHandle = window.setInterval(() => {
			void runChecks(false);
		}, 1500);
	}

	function stopPolling(): void {
		if (state.pollHandle) {
			window.clearInterval(state.pollHandle);
			state.pollHandle = null;
		}
	}

	function renderWidget(): void {
		if (!state.root || !state.shadowRoot || !state.settings.enabled) {
			return;
		}

		const resolvedTheme = resolveWidgetTheme(state.settings.widgetTheme);
		const activeBlockedCount = getActiveBlockedRouteCount();
		const collapsedGroupsList = Array.from(state.collapsedGroups).sort();
		const signature = JSON.stringify({
			overrideError,
			collapsed: state.settings.widgetCollapsed,
			widgetSide: state.settings.widgetSide,
			widgetTheme: state.settings.widgetTheme,
			resolvedTheme,
			filterMode: state.filterMode,
			collapsedGroups: collapsedGroupsList,
			activeBlockedCount,
			widgetShortcut: state.widgetShortcut,
			hints: state.rowHints,
			snapshot: {
				bundles: state.snapshot.bundles,
				classNames: state.snapshot.classNames,
				domIds: state.snapshot.domIds,
				attributes: state.snapshot.attributes,
				cookies: state.snapshot.cookies,
				localStorageKeys: state.snapshot.localStorageKeys,
				windowGlobals: state.snapshot.windowGlobals,
			},
		});

		if (signature === state.lastRenderSignature) {
			return;
		}

		const sections = [
			renderGroup("bundles", "Bundles", "Scripts we expect to load", state.snapshot.bundles),
			renderGroup("domIds", "Page elements", "IDs you can jump to on the page", state.snapshot.domIds),
			renderGroup("classNames", "Class names", "Page classes tied to ad rendering", state.snapshot.classNames),
			renderGroup("attributes", "Attributes", "Values pulled directly from the DOM", state.snapshot.attributes),
			renderGroup("cookies", "Cookies", "Browser cookies this setup may rely on", state.snapshot.cookies),
			renderGroup(
				"localStorageKeys",
				"Local storage",
				"Page storage keys this setup may need",
				state.snapshot.localStorageKeys,
			),
			renderWindowGlobalsGroup(state.snapshot.windowGlobals),
		].join("");

		const emptyFilterHtml =
			state.filterMode === "failed" && !sections
				? `<p class="adcheck-empty-filter-state">${
						countTotalChecks() === 0
							? "No checks configured yet."
							: hasPendingChecks()
								? "No failed checks so far — some checks are still running."
								: "All checks are passing — no failed checks."
					}</p>`
				: "";

		const widget = state.shadowRoot.querySelector<HTMLElement>(".adcheck-widget");
		const results = state.shadowRoot.querySelector<HTMLElement>("#adcheckResults");
		const badge = state.shadowRoot.querySelector<HTMLElement>("#adcheckStatusBadge");
		const toggleTab = state.shadowRoot.querySelector<HTMLButtonElement>("#adcheckToggleTab");
		const toggleLabel = toggleTab?.querySelector<HTMLElement>("span") ?? null;
		const themeButton = state.shadowRoot.querySelector<HTMLButtonElement>("#adcheckThemeToggleButton");
		const blockedBanner = state.shadowRoot.querySelector<HTMLElement>("#adcheckBlockedBanner");
		const allFilterBtn = state.shadowRoot.querySelector<HTMLButtonElement>('[data-filter-mode="all"]');
		const failedFilterBtn = state.shadowRoot.querySelector<HTMLButtonElement>('[data-filter-mode="failed"]');

		const savedFocusSelector = captureResultsFocusSelector(results);

		hideInfoTooltip();
		widget?.classList.toggle("is-collapsed", state.settings.widgetCollapsed);
		if (results) {
			results.innerHTML =
				(overrideError ? `<p class="adcheck-override-alert" role="alert">${escapeHtml(overrideError)}</p>` : "") +
				sections +
				emptyFilterHtml;
		}
		state.root.classList.toggle("is-left", state.settings.widgetSide === "left");
		state.root.classList.toggle("is-right", state.settings.widgetSide !== "left");
		state.root.dataset.theme = resolvedTheme;
		if (themeButton) {
			const meta = getThemeButtonMeta(state.settings.widgetTheme, resolvedTheme);
			themeButton.textContent = meta.icon;
			themeButton.title = meta.label;
			themeButton.setAttribute("aria-label", meta.label);
		}
		const failedCount = countFailedChecks();
		if (allFilterBtn && failedFilterBtn) {
			const isFailedMode = state.filterMode === "failed";
			allFilterBtn.classList.toggle("is-active", !isFailedMode);
			allFilterBtn.setAttribute("aria-pressed", String(!isFailedMode));
			failedFilterBtn.classList.toggle("is-active", isFailedMode);
			failedFilterBtn.classList.toggle("has-failures", failedCount > 0);
			failedFilterBtn.setAttribute("aria-pressed", String(isFailedMode));
			failedFilterBtn.textContent = failedCount > 0 ? `Failed (${failedCount})` : "Failed";
		}
		if (blockedBanner) {
			const bannerKey = activeBlockedCount > 0 ? `visible:${activeBlockedCount}` : "hidden";
			if (bannerKey !== state.lastBlockedBannerKey) {
				state.lastBlockedBannerKey = bannerKey;
				if (activeBlockedCount > 0) {
					const routeLabel = activeBlockedCount === 1 ? "route" : "routes";
					blockedBanner.classList.remove("is-hidden");
					blockedBanner.title = "Route blocking is active in Chrome for this page. Manage rules in the AdCheck popup.";
					blockedBanner.innerHTML = `<span class="adcheck-blocked-banner-icon" aria-hidden="true">⊘</span><span class="adcheck-blocked-banner-text">${activeBlockedCount} ${routeLabel} blocked</span>`;
				} else {
					blockedBanner.classList.add("is-hidden");
					blockedBanner.textContent = "";
					blockedBanner.removeAttribute("title");
				}
			}
		}
		if (badge) {
			const passing = countPassingChecks();
			const total = countTotalChecks();
			const allPass = passing === total && total > 0;
			badge.textContent = `${passing}/${total} clear`;
			badge.classList.toggle("is-all-pass", allPass);
			void updateActionSuccessState(allPass);
		}
		if (toggleTab) {
			toggleTab.title = state.widgetShortcut
				? `Show or hide AdCheck (${state.widgetShortcut})`
				: "Show or hide AdCheck";
		}
		if (toggleLabel) {
			toggleLabel.textContent = state.settings.widgetCollapsed ? "Open" : "Hide";
		}

		bindResultEvents();
		restoreResultsFocus(results, savedFocusSelector);
		state.lastRenderSignature = signature;
	}

	function renderGroup(groupKey: string, title: string, description: string, results: CheckResultBase[]): string {
		if (results.length === 0) {
			return "";
		}
		const visibleResults =
			state.filterMode === "failed"
				? results.filter((result) => result.status === "fail")
				: results;
		if (visibleResults.length === 0) {
			return "";
		}
		const isCollapsed = state.collapsedGroups.has(groupKey);
		const passedCount = results.filter((result) => result.status === "pass").length;
		const allPass = passedCount === results.length;
		const metaText =
			state.filterMode === "failed"
				? `${visibleResults.length} failed`
				: `${passedCount}/${results.length}`;
		const metaClass =
			state.filterMode === "failed"
				? "adcheck-group-meta is-has-fail"
				: allPass
					? "adcheck-group-meta is-all-pass"
					: "adcheck-group-meta";

		return `
      <section class="adcheck-group${isCollapsed ? " is-collapsed" : ""}" data-group="${escapeAttribute(groupKey)}">
        <div class="adcheck-group-heading">
          <div class="adcheck-group-title">
            <button class="adcheck-group-toggle" type="button" data-group-toggle="${escapeAttribute(groupKey)}" aria-expanded="${String(!isCollapsed)}">
              <span class="adcheck-group-chevron" aria-hidden="true">›</span>
              <span class="adcheck-group-title-text">${escapeHtml(title)}</span>
            </button>
            <button class="adcheck-info-btn" type="button" data-info-id="group:${escapeAttribute(groupKey)}" aria-label="About this section">
              <span class="adcheck-info-icon">i</span>
              <span class="adcheck-info-tooltip">${escapeHtml(description)}</span>
            </button>
          </div>
          <div class="${metaClass}">${metaText}</div>
        </div>
        <div class="adcheck-results">
          ${visibleResults.map((result) => renderResult(result)).join("")}
        </div>
      </section>
    `;
	}

	function renderResult(result: CheckResultBase): string {
		const rowClass = `adcheck-result-row is-${result.status}${isDomResult(result) ? " is-clickable" : ""}`;
		const statusIcon = result.status === "pass" ? "✓" : result.status === "fail" ? "×" : "";
		const hint = state.rowHints[result.key];
		const duplicateBadge = isBundleResult(result) ? renderDuplicateBundleBadge(result) : "";
		const domAction =
			isDomResult(result) && result.found
				? `<button class="adcheck-dom-jump" data-dom-id="${escapeAttribute(result.targetId)}" type="button">↗ Jump to element</button>`
				: "";
		const isHtmlDetail =
			(result as AttributeCheckResult & { detailIsHtml?: boolean }).detailIsHtml === true;
		const visibleDetail = result.failureMessage
			? escapeHtml(result.failureMessage)
			: isAttributeResult(result) && result.values.length > 0
				? result.values
						.map(
							(valueSummary, index) =>
								`<span class="adcheck-attr-chip-group"><code class="adcheck-code-chip">${escapeHtml(valueSummary.value)}</code>${renderCopyButton(`attr:${result.attributeName}:${index}`, valueSummary.value, valueSummary.value ? `Copy ${valueSummary.value}` : "Copy empty value", true)}${valueSummary.count > 1 ? `<span class="adcheck-count-badge">×${valueSummary.count}</span>` : ""}</span>`,
						)
						.join(" ")
				: isHtmlDetail
					? result.detail
					: escapeHtml(result.detail);
		const detailClass = result.failureMessage
			? "adcheck-result-detail is-failure"
			: "adcheck-result-detail";

		let expandableBlock = "";
		let actionButtons = "";

		if (isBundleResult(result) && result.matchedUrl) {
			const matchedUrls = result.matchedUrls && result.matchedUrls.length > 0
				? result.matchedUrls
				: [result.matchedUrl];
			const disclosureKey = `disclosure:${result.key}`;
			const isOpen = state.openDisclosures.has(disclosureKey);
			if (matchedUrls.length > 1) {
				expandableBlock = `
          <details class="adcheck-global-expand" data-disclosure-key="${escapeAttribute(disclosureKey)}"${isOpen ? " open" : ""}>
            <summary class="adcheck-global-expand-btn">Show ${matchedUrls.length} matched URLs</summary>
            <pre class="adcheck-global-value-full adcheck-value-wrap">${escapeHtml(matchedUrls.join("\n"))}</pre>
          </details>`;
			} else if (result.matchedUrl.length > 72) {
				expandableBlock = `
          <details class="adcheck-global-expand" data-disclosure-key="${escapeAttribute(disclosureKey)}"${isOpen ? " open" : ""}>
            <summary class="adcheck-global-expand-btn">Show full URL</summary>
            <pre class="adcheck-global-value-full adcheck-value-wrap">${escapeHtml(result.matchedUrl)}</pre>
          </details>`;
			}
			actionButtons += renderCopyButton(`bundle-url:${result.key}`, result.matchedUrl, "Copy URL");
		} else if (isStorageResult(result) && result.status === "pass" && result.valuePreview !== undefined) {
			if (result.valuePreview.length > 54) {
				const disclosureKey = `disclosure:${result.key}`;
				const isOpen = state.openDisclosures.has(disclosureKey);
				expandableBlock = `
          <details class="adcheck-global-expand" data-disclosure-key="${escapeAttribute(disclosureKey)}"${isOpen ? " open" : ""}>
            <summary class="adcheck-global-expand-btn">Show full value</summary>
            <pre class="adcheck-global-value-full adcheck-value-wrap">${escapeHtml(result.valuePreview)}</pre>
          </details>`;
			}
			actionButtons += renderCopyButton(`storage-val:${result.key}`, result.valuePreview, "Copy value");
		}

		const pathBlock =
			result.sourceName && result.sourceName !== result.label
				? `<div class="adcheck-result-path-row"><p class="adcheck-result-path">${escapeHtml(result.sourceName)}</p>${renderCopyButton(`source-name:${result.key}`, result.sourceName, "Copy name", true)}</div>`
				: "";

		return `
      <div class="${rowClass}" ${isDomResult(result) ? `data-dom-result="${escapeAttribute(result.targetId)}"` : ""}>
        <div class="adcheck-status-icon is-${result.status}">${statusIcon}</div>
        <div class="adcheck-result-body">
          <div class="adcheck-result-label-row">
            <span class="adcheck-result-label" title="${escapeAttribute(result.sourceName ?? result.label)}">${escapeHtml(result.label)}</span>
            <span class="adcheck-result-pill is-${result.status}">${escapeHtml(result.status)}</span>
            ${duplicateBadge}
            <button class="adcheck-info-btn" type="button" data-info-id="result:${escapeAttribute(result.key)}" aria-label="What does this check?">
              <span class="adcheck-info-icon">i</span>
              <span class="adcheck-info-tooltip">${escapeHtml(result.explanation)}</span>
            </button>
          </div>
          ${pathBlock}
          <p class="${detailClass}">${visibleDetail}</p>
          ${expandableBlock}
          ${actionButtons ? `<div class="adcheck-result-actions">${actionButtons}</div>` : ""}
          ${hint ? `<p class="adcheck-result-detail is-failure">${escapeHtml(hint)}</p>` : ""}
          ${domAction}
        </div>
      </div>
    `;
	}

	function renderWindowGlobalsGroup(results: WindowGlobalCheckResult[]): string {
		if (results.length === 0) {
			return "";
		}
		const visibleResults =
			state.filterMode === "failed"
				? results.filter((result) => result.status === "fail")
				: results;
		if (visibleResults.length === 0) {
			return "";
		}

		const groupKey = "windowGlobals";
		const isCollapsed = state.collapsedGroups.has(groupKey);
		const passedCount = results.filter((result) => result.status === "pass").length;
		const allPass = passedCount === results.length;
		const metaText =
			state.filterMode === "failed"
				? `${visibleResults.length} failed`
				: `${passedCount}/${results.length}`;
		const metaClass =
			state.filterMode === "failed"
				? "adcheck-group-meta is-has-fail"
				: allPass
					? "adcheck-group-meta is-all-pass"
					: "adcheck-group-meta";

		const rows = visibleResults
			.map((result) => {
				const statusIcon = result.status === "pass" ? "✓" : result.status === "fail" ? "×" : "";
				const hint = state.rowHints[result.key];
				const typeBadge =
					result.status === "pass" && result.valueType
						? ` <span class="adcheck-type-badge">${escapeHtml(result.valueType)}</span>`
						: "";

				let valueBlock = "";
				let actionButtons = "";
				if (result.status === "pass") {
					if (result.isLargeObject) {
						// Build a readable summary line instead of truncating
						let summary = result.valueType;
						const firstLine = result.rawValue.split("\n")[0] ?? "";
						if (result.valueType === "object") {
							const keyCount = (result.rawValue.match(/^\s+"/gm) || []).length;
							summary = keyCount > 0 ? `object · ${keyCount} keys` : "object";
						} else if (result.valueType === "array") {
							const itemCount = (result.rawValue.match(/^\s{2}[^\s/]/gm) || []).length;
							summary = itemCount > 0 ? `array · ${itemCount} items` : "array";
						} else {
							summary = firstLine.length > 60 ? firstLine.slice(0, 60) + "…" : firstLine;
						}

						const disclosureKey = `disclosure:${result.key}`;
						const isOpen = state.openDisclosures.has(disclosureKey);
						valueBlock = `
              <div class="adcheck-global-summary">
                <span class="adcheck-global-summary-label">${escapeHtml(summary)}</span>
              </div>
              <details class="adcheck-global-expand" data-disclosure-key="${escapeAttribute(disclosureKey)}"${isOpen ? " open" : ""}>
                <summary class="adcheck-global-expand-btn">Show full value</summary>
                <pre class="adcheck-global-value-full">${escapeHtml(result.rawValue)}</pre>
              </details>`;
					} else {
						valueBlock = `<code class="adcheck-code-chip adcheck-global-code">${escapeHtml(result.rawValue)}</code>`;
					}
					actionButtons += renderCopyButton(`wg-val:${result.key}`, result.rawValue, "Copy value");
				}

				const hasCustomLabel = result.label !== result.path;
				if (!hasCustomLabel) {
					actionButtons += renderCopyButton(`wg-path:${result.key}`, result.path, "Copy path");
				}

				const pathBlock = hasCustomLabel
					? `<div class="adcheck-result-path-row"><p class="adcheck-result-path">${escapeHtml(result.path)}</p>${renderCopyButton(`wg-path:${result.key}`, result.path, "Copy path", true)}</div>`
					: "";

				const detailText = result.failureMessage
					? `<p class="adcheck-result-detail is-failure">${escapeHtml(result.failureMessage)}</p>`
					: result.status !== "pass"
						? `<p class="adcheck-result-detail">${escapeHtml(result.detail)}</p>`
						: "";

				return `
          <div class="adcheck-result-row is-${result.status}">
            <div class="adcheck-status-icon is-${result.status}">${statusIcon}</div>
            <div class="adcheck-result-body">
              <div class="adcheck-result-label-row">
                <span class="adcheck-result-label" title="${escapeAttribute(result.path)}">${escapeHtml(result.label)}</span>
                <span class="adcheck-result-pill is-${result.status}">${escapeHtml(result.status)}</span>
                ${typeBadge}
                <button class="adcheck-info-btn" type="button" data-info-id="result:${escapeAttribute(result.key)}" aria-label="What does this check?">
                  <span class="adcheck-info-icon">i</span>
                  <span class="adcheck-info-tooltip">${escapeHtml(result.explanation)}</span>
                </button>
              </div>
              ${pathBlock}
              ${detailText}
              ${valueBlock}
              ${actionButtons ? `<div class="adcheck-result-actions">${actionButtons}</div>` : ""}
              ${hint ? `<p class="adcheck-result-detail is-failure">${escapeHtml(hint)}</p>` : ""}
            </div>
          </div>
        `;
			})
			.join("");

		return `
      <section class="adcheck-group${isCollapsed ? " is-collapsed" : ""}" data-group="${groupKey}">
        <div class="adcheck-group-heading">
          <div class="adcheck-group-title">
            <button class="adcheck-group-toggle" type="button" data-group-toggle="${groupKey}" aria-expanded="${String(!isCollapsed)}">
              <span class="adcheck-group-chevron" aria-hidden="true">›</span>
              <span class="adcheck-group-title-text">Window globals</span>
            </button>
            <button class="adcheck-info-btn" type="button" data-info-id="group:${groupKey}" aria-label="About this section">
              <span class="adcheck-info-icon">i</span>
              <span class="adcheck-info-tooltip">Values read from the page's window object</span>
            </button>
          </div>
          <div class="${metaClass}">${metaText}</div>
        </div>
        <div class="adcheck-results">
          ${rows}
        </div>
      </section>
    `;
	}

	function bindWidgetEvents(): void {
		if (!state.shadowRoot) {
			return;
		}

		state.shadowRoot
			.querySelector<HTMLButtonElement>("#adcheckRefreshButton")
			?.addEventListener("click", () => {
				void runChecks(true);
			});

		const toggleTab = state.shadowRoot.querySelector<HTMLButtonElement>("#adcheckToggleTab");
		toggleTab?.addEventListener("click", () => {
			void persistCollapsedState(!state.settings.widgetCollapsed);
		});
		toggleTab?.addEventListener("pointerenter", () => {
			void refreshWidgetShortcut();
		});
		toggleTab?.addEventListener("focus", () => {
			void refreshWidgetShortcut();
		});

		state.shadowRoot
			.querySelector<HTMLButtonElement>("#adcheckSideToggleButton")
			?.addEventListener("click", () => {
				void persistWidgetSide(state.settings.widgetSide === "left" ? "right" : "left");
			});

		state.shadowRoot
			.querySelector<HTMLButtonElement>("#adcheckThemeToggleButton")
			?.addEventListener("click", () => {
				void persistWidgetTheme(nextWidgetTheme(state.settings.widgetTheme));
			});

		for (const button of Array.from(
			state.shadowRoot.querySelectorAll<HTMLButtonElement>("[data-filter-mode]"),
		)) {
			button.addEventListener("click", () => {
				const mode = button.dataset.filterMode === "failed" ? "failed" : "all";
				if (state.filterMode !== mode) {
					state.filterMode = mode;
					renderWidget();
				}
			});
		}

		state.shadowRoot.addEventListener("pointerover", handleInfoTooltipEvent);
		state.shadowRoot.addEventListener("pointerout", handleInfoTooltipEvent);
		state.shadowRoot.addEventListener("focusin", handleInfoTooltipEvent);
		state.shadowRoot.addEventListener("focusout", handleInfoTooltipEvent);
		state.shadowRoot
			.querySelector<HTMLElement>(".adcheck-widget-shell")
			?.addEventListener("scroll", scheduleInfoTooltipReposition, { passive: true });
		window.addEventListener("scroll", scheduleInfoTooltipReposition, true);
		window.addEventListener("resize", scheduleInfoTooltipReposition);
	}

	function bindResultEvents(): void {
		if (!state.shadowRoot) {
			return;
		}

		for (const button of Array.from(
			state.shadowRoot.querySelectorAll<HTMLButtonElement>("[data-group-toggle]"),
		)) {
			button.addEventListener("click", () => {
				const groupKey = button.dataset.groupToggle ?? "";
				if (!groupKey) {
					return;
				}
				const shouldCollapse = !state.collapsedGroups.has(groupKey);
				void persistCollapsedGroup(groupKey, shouldCollapse);
			});
		}

		for (const details of Array.from(
			state.shadowRoot.querySelectorAll<HTMLDetailsElement>("details[data-disclosure-key]"),
		)) {
			details.addEventListener("toggle", () => {
				const key = details.dataset.disclosureKey ?? "";
				if (!key) {
					return;
				}
				if (details.open) {
					state.openDisclosures.add(key);
				} else {
					state.openDisclosures.delete(key);
				}
			});
		}

		for (const button of Array.from(
			state.shadowRoot.querySelectorAll<HTMLButtonElement>("[data-copy-id]"),
		)) {
			button.addEventListener("click", (event: Event) => {
				event.stopPropagation();
				void handleCopyClick(button);
			});
		}

		for (const button of Array.from(
			state.shadowRoot.querySelectorAll<HTMLButtonElement>("[data-dom-id]"),
		)) {
			button.addEventListener("click", (event: Event) => {
				event.stopPropagation();
				void navigateToDomId(button.dataset.domId ?? "");
			});
		}

		for (const row of Array.from(state.shadowRoot.querySelectorAll<HTMLElement>("[data-dom-result]"))) {
			row.addEventListener("click", (event: Event) => {
				const target = event.target instanceof Element ? event.target : null;
				if (target?.closest("button, details, summary")) {
					return;
				}
				void navigateToDomId(row.dataset.domResult ?? "");
			});
		}
	}

	function captureResultsFocusSelector(results: HTMLElement | null): string | null {
		if (!results || !state.shadowRoot) {
			return null;
		}
		const active = state.shadowRoot.activeElement;
		if (!(active instanceof HTMLElement) || !results.contains(active)) {
			return null;
		}
		if (active.dataset.groupToggle) {
			return `[data-group-toggle="${cssEscape(active.dataset.groupToggle)}"]`;
		}
		if (active.dataset.copyId) {
			return `[data-copy-id="${cssEscape(active.dataset.copyId)}"]`;
		}
		if (active.dataset.domId) {
			return `[data-dom-id="${cssEscape(active.dataset.domId)}"]`;
		}
		if (active.dataset.infoId) {
			return `[data-info-id="${cssEscape(active.dataset.infoId)}"]`;
		}
		if (active.tagName.toLowerCase() === "summary") {
			const details = active.closest<HTMLDetailsElement>("details[data-disclosure-key]");
			if (details?.dataset.disclosureKey) {
				return `details[data-disclosure-key="${cssEscape(details.dataset.disclosureKey)}"] > summary`;
			}
		}
		return null;
	}

	function restoreResultsFocus(results: HTMLElement | null, selector: string | null): void {
		if (!results || !selector) {
			return;
		}
		const target = results.querySelector<HTMLElement>(selector);
		target?.focus({ preventScroll: true });
	}

	function applyCopyButtonVisual(button: HTMLButtonElement, feedback: "copied" | "failed" | undefined): void {
		const isCompact = button.classList.contains("is-compact");
		const defaultLabel = button.dataset.copyLabel ?? "Copy";
		button.classList.toggle("is-copied", feedback === "copied");
		button.classList.toggle("is-copy-failed", feedback === "failed");
		if (feedback === "copied") {
			button.innerHTML = isCompact
				? CHECK_ICON_SVG
				: `${CHECK_ICON_SVG}<span class="adcheck-copy-btn-text">Copied</span>`;
			return;
		}
		if (feedback === "failed") {
			button.innerHTML = isCompact
				? FAIL_ICON_SVG
				: `${FAIL_ICON_SVG}<span class="adcheck-copy-btn-text">Copy failed</span>`;
			return;
		}
		button.innerHTML = `${COPY_ICON_SVG}${isCompact ? "" : `<span class="adcheck-copy-btn-text">${escapeHtml(defaultLabel)}</span>`}`;
	}

	async function handleCopyClick(button: HTMLButtonElement): Promise<void> {
		const copyId = button.dataset.copyId ?? "";
		const value = copyPayloads.get(copyId);
		const copied = value !== undefined ? await copyToClipboard(value) : false;
		const feedback: "copied" | "failed" = copied ? "copied" : "failed";

		const existingTimer = copyResetTimers.get(copyId);
		if (existingTimer !== undefined) {
			window.clearTimeout(existingTimer);
		}

		state.copyFeedback.set(copyId, feedback);
		const liveButton =
			(state.shadowRoot?.querySelector<HTMLButtonElement>(`[data-copy-id="${cssEscape(copyId)}"]`)) ??
			button;
		applyCopyButtonVisual(liveButton, feedback);

		const timer = window.setTimeout(() => {
			state.copyFeedback.delete(copyId);
			copyResetTimers.delete(copyId);
			const currentButton =
				state.shadowRoot?.querySelector<HTMLButtonElement>(`[data-copy-id="${cssEscape(copyId)}"]`) ??
				(liveButton.isConnected ? liveButton : null);
			if (currentButton) {
				applyCopyButtonVisual(currentButton, undefined);
			}
		}, 1400);
		copyResetTimers.set(copyId, timer);
	}

	async function copyToClipboard(text: string): Promise<boolean> {
		try {
			if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
				await navigator.clipboard.writeText(text);
				return true;
			}
		} catch {
			// Fall back to execCommand when Clipboard API is restricted.
		}

		const previousFocus =
			(state.shadowRoot?.activeElement instanceof HTMLElement ? state.shadowRoot.activeElement : null) ??
			(document.activeElement instanceof HTMLElement ? document.activeElement : null);
		let textarea: HTMLTextAreaElement | null = null;
		const copyHandler = (event: ClipboardEvent) => {
			if (event.clipboardData) {
				event.clipboardData.setData("text/plain", text);
				event.preventDefault();
			}
		};
		try {
			textarea = document.createElement("textarea");
			textarea.value = text;
			textarea.setAttribute("readonly", "");
			textarea.style.position = "fixed";
			textarea.style.left = "0";
			textarea.style.top = "0";
			textarea.style.transform = "translateX(-200vw)";
			textarea.style.opacity = "0";
			document.body?.appendChild(textarea);
			textarea.focus({ preventScroll: true });
			textarea.select();
			textarea.setSelectionRange(0, textarea.value.length);
			document.addEventListener("copy", copyHandler, true);
			return typeof document.execCommand === "function" && document.execCommand("copy");
		} catch {
			return false;
		} finally {
			document.removeEventListener("copy", copyHandler, true);
			textarea?.remove();
			previousFocus?.focus?.({ preventScroll: true });
		}
	}

	function renderCopyButton(copyId: string, value: string, label: string, compact = false): string {
		copyPayloads.set(copyId, value);
		const feedback = state.copyFeedback.get(copyId);
		const classes = [
			"adcheck-copy-btn",
			compact ? "is-compact" : "",
			feedback === "copied" ? "is-copied" : "",
			feedback === "failed" ? "is-copy-failed" : "",
		]
			.filter(Boolean)
			.join(" ");
		const content =
			feedback === "copied"
				? compact
					? CHECK_ICON_SVG
					: `${CHECK_ICON_SVG}<span class="adcheck-copy-btn-text">Copied</span>`
				: feedback === "failed"
					? compact
						? FAIL_ICON_SVG
						: `${FAIL_ICON_SVG}<span class="adcheck-copy-btn-text">Copy failed</span>`
					: `${COPY_ICON_SVG}${compact ? "" : `<span class="adcheck-copy-btn-text">${escapeHtml(label)}</span>`}`;
		return `<button class="${classes}" type="button" data-copy-id="${escapeAttribute(copyId)}" data-copy-label="${escapeAttribute(label)}" aria-label="${escapeAttribute(label)}" title="${escapeAttribute(label)}">${content}</button>`;
	}

	function renderDuplicateBundleBadge(result: BundleCheckResult): string {
		if ((result.loadCount ?? 0) > 1) {
			const count = result.loadCount!;
			return `<span class="adcheck-duplicate-badge" title="The same script URL was loaded ${count} times on this page — check for duplicate tag installation.">Loaded ${count}×</span>`;
		}
		if ((result.requestCount ?? 0) > 1) {
			const count = result.requestCount!;
			return `<span class="adcheck-duplicate-badge" title="The same script URL was requested ${count} times on this page.">Requested ${count}×</span>`;
		}
		if ((result.duplicateUrlCount ?? 0) > 1) {
			const count = result.duplicateUrlCount!;
			return `<span class="adcheck-multi-url-badge" title="${count} different script URLs matched this pattern. Expand to inspect all URLs.">${count} URLs matched</span>`;
		}
		return "";
	}

	function getActiveBlockedRouteCount(): number {
		if (!state.settings.enabled || shouldIgnoreCurrentPage(state.settings)) {
			return 0;
		}
		return state.installedBlockedRoutesCount;
	}

	function handleInfoTooltipEvent(event: Event): void {
		const target =
			event.target instanceof Element
				? event.target.closest<HTMLButtonElement>(".adcheck-info-btn")
				: null;
		if (!(target instanceof HTMLButtonElement)) {
			if (event.type === "pointerout" || event.type === "focusout") {
				hideInfoTooltip();
			}
			return;
		}

		if (event.type === "pointerout") {
			const related = (event as PointerEvent).relatedTarget;
			if (related instanceof Node && target.contains(related)) {
				return;
			}
			hideInfoTooltip();
			return;
		}

		if (event.type === "focusout") {
			const related = (event as FocusEvent).relatedTarget;
			if (related instanceof Node && target.contains(related)) {
				return;
			}
			hideInfoTooltip();
			return;
		}

		showInfoTooltip(target);
	}

	function showInfoTooltip(button: HTMLButtonElement): void {
		const tooltipEl = state.infoTooltipEl;
		if (!tooltipEl) {
			return;
		}

		const content = button.querySelector<HTMLElement>(".adcheck-info-tooltip")?.textContent?.trim();
		if (!content) {
			return;
		}

		if (state.infoTooltipHideTimeout) {
			window.clearTimeout(state.infoTooltipHideTimeout);
			state.infoTooltipHideTimeout = null;
		}

		state.infoTooltipTarget = button;
		tooltipEl.textContent = content;
		tooltipEl.classList.add("is-visible");
		tooltipEl.setAttribute("data-placement", "top");
		scheduleInfoTooltipReposition();
	}

	function ensureInfoTooltipLayer(): HTMLDivElement | null {
		if (!state.shadowRoot) {
			return null;
		}

		const existing = state.shadowRoot.getElementById("adcheckInfoTooltip");
		if (existing instanceof HTMLDivElement) {
			return existing;
		}

		const tooltipEl = document.createElement("div");
		tooltipEl.id = "adcheckInfoTooltip";
		tooltipEl.className = "adcheck-info-tooltip-layer";
		tooltipEl.setAttribute("aria-hidden", "true");
		state.shadowRoot.appendChild(tooltipEl);
		return tooltipEl;
	}

	function scheduleInfoTooltipReposition(): void {
		if (!state.infoTooltipEl || !state.infoTooltipTarget) {
			return;
		}

		if (state.infoTooltipRaf !== null) {
			window.cancelAnimationFrame(state.infoTooltipRaf);
		}

		state.infoTooltipRaf = window.requestAnimationFrame(() => {
			state.infoTooltipRaf = null;
			positionInfoTooltip();
		});
	}

	function positionInfoTooltip(): void {
		const tooltipEl = state.infoTooltipEl;
		const target = state.infoTooltipTarget;
		if (!tooltipEl || !target) {
			return;
		}

		const targetRect = target.getBoundingClientRect();
		const shell = state.shadowRoot?.querySelector<HTMLElement>(".adcheck-widget-shell");
		if (shell) {
			const shellRect = shell.getBoundingClientRect();
			if (targetRect.bottom < shellRect.top || targetRect.top > shellRect.bottom) {
				hideInfoTooltip();
				return;
			}
		}
		const tooltipRect = tooltipEl.getBoundingClientRect();
		const viewportWidth = window.innerWidth;
		const viewportHeight = window.innerHeight;
		const viewportMarginPx = 12;
		const verticalGapPx = 10;
		const centeredLeft = targetRect.left + targetRect.width / 2 - tooltipRect.width / 2;
		const left = Math.max(
			viewportMarginPx,
			Math.min(centeredLeft, viewportWidth - viewportMarginPx - tooltipRect.width),
		);

		let top = targetRect.top - tooltipRect.height - verticalGapPx;
		let placement: "top" | "bottom" = "top";
		if (top < viewportMarginPx) {
			top = targetRect.bottom + verticalGapPx;
			placement = "bottom";
		}
		if (top + tooltipRect.height > viewportHeight - viewportMarginPx) {
			top = Math.max(viewportMarginPx, viewportHeight - viewportMarginPx - tooltipRect.height);
		}

		tooltipEl.style.left = `${Math.round(left)}px`;
		tooltipEl.style.top = `${Math.round(top)}px`;
		tooltipEl.setAttribute("data-placement", placement);
	}

	function hideInfoTooltip(): void {
		const tooltipEl = state.infoTooltipEl;
		if (!tooltipEl) {
			return;
		}

		state.infoTooltipTarget = null;
		if (state.infoTooltipRaf !== null) {
			window.cancelAnimationFrame(state.infoTooltipRaf);
			state.infoTooltipRaf = null;
		}

		if (state.infoTooltipHideTimeout) {
			window.clearTimeout(state.infoTooltipHideTimeout);
		}

		state.infoTooltipHideTimeout = window.setTimeout(() => {
			tooltipEl.classList.remove("is-visible");
			tooltipEl.removeAttribute("data-placement");
			tooltipEl.style.left = "";
			tooltipEl.style.top = "";
			tooltipEl.textContent = "";
			state.infoTooltipHideTimeout = null;
		}, 80);
	}

	function isElementHiddenOrCollapsed(el: HTMLElement): boolean {
		const style = window.getComputedStyle(el);
		if (style.display === "none" || style.visibility === "hidden") {
			return true;
		}
		const rect = el.getBoundingClientRect();
		return rect.width === 0 || rect.height === 0;
	}

	function findScrollTarget(target: HTMLElement): HTMLElement {
		const isUnusable = (el: HTMLElement): boolean => {
			const style = window.getComputedStyle(el);
			return style.position === "fixed" || isElementHiddenOrCollapsed(el);
		};

		if (!isUnusable(target)) {
			return target;
		}

		let current: HTMLElement | null = target.parentElement;
		while (current && current !== document.body && current !== document.documentElement) {
			if (!isUnusable(current)) {
				return current;
			}
			current = current.parentElement;
		}

		return target;
	}

	function hasScrollableAncestor(element: HTMLElement): boolean {
		let current: HTMLElement | null = element.parentElement;
		while (current && current !== document.body && current !== document.documentElement) {
			const style = window.getComputedStyle(current);
			const scrollableY =
				(style.overflowY === "auto" || style.overflowY === "scroll" || style.overflowY === "overlay") &&
				current.scrollHeight > current.clientHeight + 1;
			if (scrollableY) {
				return true;
			}
			current = current.parentElement;
		}
		return false;
	}

	function getUnstuckDocumentTop(element: HTMLElement, stickyElements: HTMLElement[]): number {
		const previousPositions = stickyElements.map((el) => ({
			el,
			value: el.style.getPropertyValue("position"),
			priority: el.style.getPropertyPriority("position"),
		}));
		try {
			for (const el of stickyElements) {
				el.style.setProperty("position", "relative", "important");
			}
			return element.getBoundingClientRect().top + window.scrollY;
		} finally {
			for (const item of previousPositions) {
				if (item.value) {
					item.el.style.setProperty("position", item.value, item.priority);
				} else {
					item.el.style.removeProperty("position");
				}
			}
		}
	}

	async function navigateToDomId(domId: string): Promise<void> {
		if (!domId) {
			return;
		}

		const target = document.getElementById(domId);
		if (!target) {
			setRowHint(`dom:${domId}`, "Element not found on this page.");
			return;
		}

		const targetStyle = window.getComputedStyle(target);
		const targetIsHidden = isElementHiddenOrCollapsed(target);

		// If a fixed-position element is already visible on screen, highlight it in
		// place instead of scrolling away to an unrelated normal-flow parent.
		if (targetStyle.position === "fixed" && !targetIsHidden) {
			target.classList.add(HIGHLIGHT_CLASS);
			window.setTimeout(() => {
				target.classList.remove(HIGHLIGHT_CLASS);
			}, 2000);
			return;
		}

		const scrollTarget = findScrollTarget(target);
		const rect = scrollTarget.getBoundingClientRect();
		const stickyElements: HTMLElement[] = [];
		let cur: HTMLElement | null = scrollTarget;
		while (cur && cur !== document.documentElement) {
			if (window.getComputedStyle(cur).position === "sticky") {
				stickyElements.push(cur);
			}
			cur = cur.parentElement;
		}

		if (stickyElements.length > 0 && !hasScrollableAncestor(scrollTarget)) {
			const docTop = getUnstuckDocumentTop(scrollTarget, stickyElements);
			window.scrollTo({
				top: Math.max(0, docTop - Math.round((window.innerHeight - rect.height) / 2)),
				behavior: "smooth",
			});
		} else {
			scrollTarget.scrollIntoView({
				behavior: "smooth",
				block: "center",
				inline: "nearest",
			});
		}

		const highlightTarget = targetIsHidden ? scrollTarget : target;
		highlightTarget.classList.add(HIGHLIGHT_CLASS);
		window.setTimeout(() => {
			highlightTarget.classList.remove(HIGHLIGHT_CLASS);
		}, 2000);
	}

	function setRowHint(key: string, message: string): void {
		state.rowHints[key] = message;
		renderWidget();
		window.setTimeout(() => {
			if (state.rowHints[key] === message) {
				delete state.rowHints[key];
				renderWidget();
			}
		}, 2000);
	}

	let collapsedGroupsPersistGeneration = 0;
	let lastPersistedCollapsedGroupsGeneration = 0;
	let lastPersistedCollapsedGroups: string[] = [];
	let collapsedGroupsSaveQueue: Promise<void> = Promise.resolve();

	async function loadCollapsedGroups(): Promise<string[]> {
		try {
			const result = await chrome.storage.local.get(AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY);
			return AdCheckShared.normalizeCollapsedGroups(
				result[AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY],
			);
		} catch {
			return [];
		}
	}

	function persistCollapsedGroup(groupKey: string, collapsed: boolean): Promise<void> {
		const validKeys = new Set<string>(AdCheckShared.WIDGET_GROUP_KEYS);
		if (!validKeys.has(groupKey)) {
			return Promise.resolve();
		}

		const generation = ++collapsedGroupsPersistGeneration;
		const optimistic = new Set(state.collapsedGroups);
		if (collapsed) {
			optimistic.add(groupKey);
		} else {
			optimistic.delete(groupKey);
		}
		state.collapsedGroups = optimistic;
		renderWidget();

		const task = collapsedGroupsSaveQueue.then(async () => {
			try {
				const current = new Set(await loadCollapsedGroups());
				if (collapsed) {
					current.add(groupKey);
				} else {
					current.delete(groupKey);
				}
				const merged = AdCheckShared.normalizeCollapsedGroups(Array.from(current));
				await chrome.storage.local.set({
					[AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY]: merged,
				});
				if (generation >= lastPersistedCollapsedGroupsGeneration) {
					lastPersistedCollapsedGroupsGeneration = generation;
					lastPersistedCollapsedGroups = [...merged];
				}
				if (generation === collapsedGroupsPersistGeneration) {
					state.collapsedGroups = new Set(merged);
					renderWidget();
				}
			} catch (error: unknown) {
				if (generation === collapsedGroupsPersistGeneration) {
					state.collapsedGroups = new Set(lastPersistedCollapsedGroups);
					renderWidget();
				}
				if (isExtensionContextInvalidatedError(error)) {
					return;
				}

				console.warn("AdCheck could not save collapsed widget groups:", error);
			}
		});
		collapsedGroupsSaveQueue = task.catch(() => undefined);
		return task;
	}

	async function persistCollapsedGroups(nextGroups: string[]): Promise<void> {
		const normalized = AdCheckShared.normalizeCollapsedGroups(nextGroups);
		const generation = ++collapsedGroupsPersistGeneration;
		state.collapsedGroups = new Set(normalized);
		renderWidget();

		try {
			await chrome.storage.local.set({
				[AdCheckShared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY]: normalized,
			});
			if (generation >= lastPersistedCollapsedGroupsGeneration) {
				lastPersistedCollapsedGroupsGeneration = generation;
				lastPersistedCollapsedGroups = [...normalized];
			}
		} catch (error: unknown) {
			if (generation === collapsedGroupsPersistGeneration) {
				state.collapsedGroups = new Set(lastPersistedCollapsedGroups);
				renderWidget();
			}
			if (isExtensionContextInvalidatedError(error)) {
				return;
			}

			console.warn("AdCheck could not save collapsed widget groups:", error);
		}
	}

	let collapsedPersistGeneration = 0;
	let lastPersistedGeneration = 0;
	let lastPersistedCollapsed = state.settings.widgetCollapsed;
	async function persistCollapsedState(nextCollapsed: boolean): Promise<void> {
		const generation = ++collapsedPersistGeneration;
		const merged = {
			...state.settings,
			widgetCollapsed: nextCollapsed,
		};
		state.settings = merged;
		renderWidget();

		try {
			await chrome.storage.sync.set({
				[AdCheckShared.STORAGE_KEY]: merged,
			});
			if (generation >= lastPersistedGeneration) {
				lastPersistedGeneration = generation;
				lastPersistedCollapsed = nextCollapsed;
			}
		} catch (error: unknown) {
			if (generation === collapsedPersistGeneration) {
				state.settings = {
					...state.settings,
					widgetCollapsed: lastPersistedCollapsed,
				};
				renderWidget();
			}
			if (isExtensionContextInvalidatedError(error)) {
				return;
			}

			console.warn("AdCheck could not save widget collapsed state:", error);
		}
	}

	async function persistWidgetSide(nextSide: Settings["widgetSide"]): Promise<void> {
		const merged = {
			...state.settings,
			widgetSide: nextSide,
		};

		try {
			await chrome.storage.sync.set({
				[AdCheckShared.STORAGE_KEY]: merged,
			});
		} catch (error: unknown) {
			if (isExtensionContextInvalidatedError(error)) {
				return;
			}

			throw error;
		}
	}

	async function persistWidgetTheme(nextTheme: Settings["widgetTheme"]): Promise<void> {
		const merged = {
			...state.settings,
			widgetTheme: nextTheme,
		};

		try {
			await chrome.storage.sync.set({
				[AdCheckShared.STORAGE_KEY]: merged,
			});
		} catch (error: unknown) {
			if (isExtensionContextInvalidatedError(error)) {
				return;
			}

			throw error;
		}
	}

	function scheduleDeadlineRender(): void {
		if (state.deadlineHandle) {
			window.clearTimeout(state.deadlineHandle);
		}

		state.deadlineHandle = window.setTimeout(() => {
			void runChecks(false);
		}, AdCheckShared.DEFAULT_WAIT_MS + 50);
	}

	function pendingOrFailedStatus(): AdCheckShared.CheckStatus {
		return hasTimedOut() ? "fail" : "pending";
	}

	function hasTimedOut(): boolean {
		return state.deadlineAt !== null && Date.now() >= state.deadlineAt;
	}

	function parseCookies(): Map<string, string> {
		const cookieMap = new Map<string, string>();

		let rawCookieString = "";

		try {
			rawCookieString = document?.cookie;
		} catch {
			return cookieMap;
		}

		if (!rawCookieString) {
			return cookieMap;
		}

		return AdCheckShared.parseCookieString(rawCookieString);
	}

	function collectAttributeValues(attributeName: string): AdCheckShared.AttributeValueSummary[] {
		const elements = document.querySelectorAll(`[${cssEscape(attributeName)}]`);
		const counts = new Map<string, number>();

		for (const element of Array.from(elements)) {
			const value = element.getAttribute(attributeName);
			if (value === null) {
				continue;
			}

			counts.set(value, (counts.get(value) ?? 0) + 1);
		}

		return Array.from(counts.entries()).map(([value, count]) => ({
			value,
			count,
		}));
	}

	function countPassingChecks(): number {
		const allResults = [
			...state.snapshot.bundles,
			...state.snapshot.classNames,
			...state.snapshot.domIds,
			...state.snapshot.attributes,
			...state.snapshot.cookies,
			...state.snapshot.localStorageKeys,
			...state.snapshot.windowGlobals,
		];

		return allResults.filter((result) => result.status === "pass").length;
	}

	function countFailedChecks(): number {
		const allResults = [
			...state.snapshot.bundles,
			...state.snapshot.classNames,
			...state.snapshot.domIds,
			...state.snapshot.attributes,
			...state.snapshot.cookies,
			...state.snapshot.localStorageKeys,
			...state.snapshot.windowGlobals,
		];

		return allResults.filter((result) => result.status === "fail").length;
	}

	function countTotalChecks(): number {
		const allResults: CheckResultBase[] = [
			...state.snapshot.bundles,
			...state.snapshot.classNames,
			...state.snapshot.domIds,
			...state.snapshot.attributes,
			...state.snapshot.cookies,
			...state.snapshot.localStorageKeys,
			...state.snapshot.windowGlobals,
		];

		return allResults.length;
	}

	function hasPendingChecks(): boolean {
		const allResults = [
			...state.snapshot.bundles,
			...state.snapshot.classNames,
			...state.snapshot.domIds,
			...state.snapshot.attributes,
			...state.snapshot.cookies,
			...state.snapshot.localStorageKeys,
			...state.snapshot.windowGlobals,
		];

		return allResults.some((result) => result.status === "pending");
	}

	function createEmptySnapshot(): PageCheckSnapshot {
		return {
			bundles: [],
			classNames: [],
			domIds: [],
			attributes: [],
			cookies: [],
			localStorageKeys: [],
			windowGlobals: [],
			lastRunAt: Date.now(),
		};
	}

	function shouldIgnoreCurrentPage(settings: Settings): boolean {
		if (settings.ignoredDomains.length === 0) {
			return false;
		}

		const hostname = window.location.hostname.toLowerCase();

		return settings.ignoredDomains.some((entry) =>
			AdCheckShared.matchesIgnoredDomain(entry, hostname, window.location.href),
		);
	}

	async function loadSettings(): Promise<Settings> {
		const response = await sendMessage<{ ok: boolean; settings?: Settings }>({
			type: "GET_SETTINGS",
		});

		return AdCheckShared.mergeSettings(response?.settings);
	}

	async function loadSiteOverrides(): Promise<SiteOverrideRule[]> {
		try {
			const result = await chrome.storage.local.get(AdCheckShared.SITE_OVERRIDE_STORAGE_KEY);
			return AdCheckShared.normalizeSiteOverrides(
				result[AdCheckShared.SITE_OVERRIDE_STORAGE_KEY] as SiteOverrideRule[] | undefined,
			);
		} catch {
			return [];
		}
	}

	async function getNetworkState(
		messageType: "GET_TAB_NETWORK_STATE" | "REFRESH_TAB_NETWORK_STATE",
	): Promise<NetworkTabState> {
		const response = await sendMessage<{ ok: boolean; state?: NetworkTabState }>({
			type: messageType,
		});

		return response?.state ?? AdCheckShared.createEmptyTabState();
	}

	async function sendMessage<ResponseType>(message: RuntimeMessage): Promise<ResponseType | null> {
		try {
			return await chrome.runtime.sendMessage(message);
		} catch {
			return null;
		}
	}

	async function updateActionSuccessState(allPass: boolean): Promise<void> {
		await sendMessage({
			type: "SET_ACTION_SUCCESS_STATE",
			allPass,
		});
	}

	function cssEscape(value: string): string {
		if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
			return CSS.escape(value);
		}

		return value.replace(/["\\\]]/g, "\\$&");
	}

	function buildSelector(element: Element): string {
		const htmlElement = element as HTMLElement;
		if (htmlElement.id) {
			return `#${cssEscape(htmlElement.id)}`;
		}

		const parts: string[] = [];
		let current: Element | null = element;
		while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
			const segment = selectorSegment(current);
			parts.unshift(segment);

			const trialSelector = parts.join(" > ");
			try {
				if (document.querySelectorAll(trialSelector).length === 1) {
					return trialSelector;
				}
			} catch {
				// Keep building a safer fallback path.
			}

			current = current.parentElement;
		}

		return parts.join(" > ");
	}

	function selectorSegment(element: Element): string {
		const htmlElement = element as HTMLElement;
		const tagName = element.tagName.toLowerCase();
		if (htmlElement.id) {
			return `#${cssEscape(htmlElement.id)}`;
		}

		const classNames = Array.from(element.classList)
			.filter((className) => !className.startsWith("adcheck-"))
			.slice(0, 2)
			.map((className) => `.${cssEscape(className)}`)
			.join("");
		if (classNames) {
			return `${tagName}${classNames}`;
		}

		const siblings = element.parentElement
			? Array.from(element.parentElement.children).filter(
					(sibling) => sibling.tagName.toLowerCase() === tagName,
				)
			: [];
		if (siblings.length <= 1) {
			return tagName;
		}

		return `${tagName}:nth-of-type(${siblings.indexOf(element) + 1})`;
	}

	function escapeHtml(value: string): string {
		return value
			.replaceAll("&", "&amp;")
			.replaceAll("<", "&lt;")
			.replaceAll(">", "&gt;")
			.replaceAll('"', "&quot;")
			.replaceAll("'", "&#39;");
	}

	function escapeAttribute(value: string): string {
		return escapeHtml(value);
	}

	function isExtensionContextInvalidatedError(error: unknown): boolean {
		return error instanceof Error && error.message.includes("Extension context invalidated");
	}

	function truncate(value: string, maxLength: number): string {
		if (value.length <= maxLength) {
			return value;
		}

		return `${value.slice(0, Math.max(0, maxLength - 1))}…`;
	}

	function isDomResult(result: CheckResultBase): result is DomCheckResult {
		return result.key.startsWith("dom:");
	}

	function isBundleResult(result: CheckResultBase): result is BundleCheckResult {
		return result.key.startsWith("bundle:");
	}

	function isStorageResult(result: CheckResultBase): result is StorageCheckResult {
		return result.key.startsWith("cookie:") || result.key.startsWith("localStorage:");
	}

	function isAttributeResult(result: CheckResultBase): result is AttributeCheckResult {
		return result.key.startsWith("attribute:");
	}
})();
