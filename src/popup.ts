/// <reference path="./shared/types.ts" />
/// <reference path="./shared/build-info.ts" />

(() => {
	type Settings = AdCheckShared.Settings;
	type SettingsSection = (typeof AdCheckShared.SETTINGS_SECTIONS)[number];
	type BlockedRouteEntry = AdCheckShared.BlockedRouteEntry;
	type SiteOverrideRule = AdCheckShared.SiteOverrideRule;
	type SitePickerSelection = AdCheckShared.SitePickerSelection;
	type UserScriptStatus = AdCheckShared.UserScriptStatus;

	interface ActiveSiteContext {
		url: string;
		hostname: string;
		tabId: number;
	}

	const formRoot = document.getElementById("settingsForm") as HTMLDivElement | null;
	const saveButton = document.getElementById("saveButton") as HTMLButtonElement | null;
	const unsavedChangesBanner = document.getElementById(
		"unsavedChangesBanner",
	) as HTMLDivElement | null;
	const unsavedChangesHint = document.getElementById(
		"unsavedChangesHint",
	) as HTMLSpanElement | null;
	const unsavedSaveButton = document.getElementById(
		"unsavedSaveButton",
	) as HTMLButtonElement | null;
	const popupVersion = document.getElementById("popupVersion") as HTMLSpanElement | null;
	const popupVersionDivider = document.getElementById(
		"popupVersionDivider",
	) as HTMLSpanElement | null;
	const resetDefaultsButton = document.getElementById(
		"resetDefaultsButton",
	) as HTMLButtonElement | null;
	const enabledToggle = document.getElementById("enabledToggle") as HTMLInputElement | null;
	const ignoreSiteControl = document.getElementById("ignoreSiteControl") as HTMLLabelElement | null;
	const ignoreSiteToggle = document.getElementById("ignoreSiteToggle") as HTMLInputElement | null;
	const ignoreSiteLabel = document.getElementById("ignoreSiteLabel") as HTMLSpanElement | null;
	const widgetShortcutControl = document.getElementById(
		"widgetShortcutControl",
	) as HTMLDivElement | null;
	const widgetShortcutKey = document.getElementById("widgetShortcutKey") as HTMLElement | null;
	const changeShortcutButton = document.getElementById(
		"changeShortcutButton",
	) as HTMLButtonElement | null;
	const statusMessage = document.getElementById("statusMessage") as HTMLParagraphElement | null;
	const popupStateLabel = document.getElementById("popupStateLabel") as HTMLParagraphElement | null;
	const importExportInput = document.getElementById(
		"importExportInput",
	) as HTMLTextAreaElement | null;
	const exportButton = document.getElementById("exportButton") as HTMLButtonElement | null;
	const importFileButton = document.getElementById("importFileButton") as HTMLButtonElement | null;
	const importFileInput = document.getElementById("importFileInput") as HTMLInputElement | null;
	const applyImportButton = document.getElementById(
		"applyImportButton",
	) as HTMLButtonElement | null;
	const importExportEditor = document.getElementById("importExportEditor") as HTMLDivElement | null;
	const toggleImportEditorButton = document.getElementById(
		"toggleImportEditorButton",
	) as HTMLButtonElement | null;
	const closeImportEditorButton = document.getElementById(
		"closeImportEditorButton",
	) as HTMLButtonElement | null;
	const siteOverrideSiteLabel = document.getElementById(
		"siteOverrideSiteLabel",
	) as HTMLParagraphElement | null;
	const siteOverrideSelectionLabel = document.getElementById(
		"siteOverrideSelectionLabel",
	) as HTMLParagraphElement | null;
	const siteOverridePermissionMessage = document.getElementById(
		"siteOverridePermissionMessage",
	) as HTMLParagraphElement | null;
	const devBuildRibbon = document.getElementById("devBuildRibbon") as HTMLDivElement | null;
	const siteOverrideEditor = document.getElementById("siteOverrideEditor") as HTMLDivElement | null;
	const toggleSiteOverrideEditorButton = document.getElementById(
		"toggleSiteOverrideEditorButton",
	) as HTMLButtonElement | null;
	const pickSiteElementButton = document.getElementById(
		"pickSiteElementButton",
	) as HTMLButtonElement | null;
	const clearSiteSelectionButton = document.getElementById(
		"clearSiteSelectionButton",
	) as HTMLButtonElement | null;
	const siteOverrideEnabledInput = document.getElementById(
		"siteOverrideEnabledInput",
	) as HTMLInputElement | null;
	const siteOverridePlacementSelect = document.getElementById(
		"siteOverridePlacementSelect",
	) as HTMLSelectElement | null;
	const siteOverrideSnippetInput = document.getElementById(
		"siteOverrideSnippetInput",
	) as HTMLTextAreaElement | null;
	const saveSiteOverrideButton = document.getElementById(
		"saveSiteOverrideButton",
	) as HTMLButtonElement | null;
	const deleteSiteOverrideButton = document.getElementById(
		"deleteSiteOverrideButton",
	) as HTMLButtonElement | null;

	const popupState: {
		activeSite: ActiveSiteContext | null;
		pickedSelection: SitePickerSelection | null;
		userScriptStatus: UserScriptStatus | null;
		currentSettings: Settings;
		savedSettings: Settings;
		savedSettingsSnapshot: string;
		importDraftDirty: boolean;
		formEditRevision: number;
	} = {
		activeSite: null,
		pickedSelection: null,
		userScriptStatus: null,
		currentSettings: AdCheckShared.cloneDefaultSettings(),
		savedSettings: AdCheckShared.cloneDefaultSettings(),
		savedSettingsSnapshot: "",
		importDraftDirty: false,
		formEditRevision: 0,
	};

	let persistSettingsQueue: Promise<void> = Promise.resolve();

	void initializePopup();

	async function initializePopup(): Promise<void> {
		if (
			!formRoot ||
			!saveButton ||
			!resetDefaultsButton ||
			!enabledToggle ||
			!ignoreSiteControl ||
			!ignoreSiteToggle ||
			!ignoreSiteLabel ||
			!statusMessage ||
			!popupStateLabel ||
			!importExportInput ||
			!exportButton ||
			!importFileButton ||
			!importFileInput ||
			!applyImportButton ||
			!importExportEditor ||
			!toggleImportEditorButton ||
			!closeImportEditorButton ||
			!siteOverrideSiteLabel ||
			!siteOverrideSelectionLabel ||
		!siteOverridePermissionMessage ||
		!siteOverrideEditor ||
		!toggleSiteOverrideEditorButton ||
		!pickSiteElementButton ||
		!clearSiteSelectionButton ||
			!siteOverrideEnabledInput ||
			!siteOverridePlacementSelect ||
			!siteOverrideSnippetInput ||
			!saveSiteOverrideButton ||
			!deleteSiteOverrideButton
		) {
			return;
		}

		const settings = await loadSettings();
		popupState.currentSettings = settings;
		renderSettingsForm(settings);
		setSavedSettingsSnapshot(settings);
		populateImportExportInput(settings);
		setImportEditorVisible(false);
		setSiteOverrideEditorVisible(false);
		updateDevBuildRibbon();
		renderPopupVersion();
		void renderWidgetShortcut();
		await initializeSiteOverridePanel();
		renderIgnoreSiteControl(settings);

		changeShortcutButton?.addEventListener("click", () => {
			void chrome.tabs
				.create({ url: "chrome://extensions/shortcuts" })
				.catch(() => {
					showStatus("Open chrome://extensions/shortcuts to edit shortcuts.");
				});
		});

		saveButton.addEventListener("click", () => {
			void saveSettings();
		});

		unsavedSaveButton?.addEventListener("click", () => {
			void saveSettings();
		});

		document.addEventListener("keydown", (event: KeyboardEvent) => {
			if (
				(event.metaKey || event.ctrlKey) &&
				!event.altKey &&
				!event.shiftKey &&
				event.key.toLowerCase() === "s"
			) {
				event.preventDefault();
				const activeEl = document.activeElement instanceof Element ? document.activeElement : null;
				if (activeEl?.closest("#siteOverrideEditor")) {
					void saveSiteOverride();
					return;
				}
				if (activeEl?.closest("#importExportEditor")) {
					void applyImportedSettings();
					return;
				}
				if (!hasUnsavedChanges()) {
					showStatus("No unsaved changes.");
					return;
				}
				void saveSettings();
			}
		});

		enabledToggle.addEventListener("change", () => {
			void persistEnabledState();
		});

		ignoreSiteToggle.addEventListener("change", () => {
			void persistIgnoreSiteState();
		});

		exportButton.addEventListener("click", () => {
			void exportSettings();
		});

		importExportInput.addEventListener("input", () => {
			popupState.importDraftDirty = true;
			previewBackup();
		});
		importFileButton.addEventListener("click", () => {
			importFileInput.click();
		});

		importFileInput.addEventListener("change", () => {
			void importSettingsFromFile();
		});

		applyImportButton.addEventListener("click", () => {
			void applyImportedSettings();
		});

		toggleImportEditorButton.addEventListener("click", () => {
			setImportEditorVisible(!isImportEditorVisible());
		});

		closeImportEditorButton.addEventListener("click", () => {
			setImportEditorVisible(false);
		});

		resetDefaultsButton.addEventListener("click", () => {
			const defaults = AdCheckShared.cloneDefaultSettings();
			renderSettingsForm(defaults);
			populateImportExportInput(defaults);
			renderIgnoreSiteControl(defaults);
			void persistSettings(defaults, "Defaults restored.");
		});

		pickSiteElementButton.addEventListener("click", () => {
			void startSiteElementPicker();
		});

		clearSiteSelectionButton.addEventListener("click", () => {
			void clearSiteSelection();
		});

		saveSiteOverrideButton.addEventListener("click", () => {
			void saveSiteOverride();
		});

		deleteSiteOverrideButton.addEventListener("click", () => {
			void deleteSiteOverride();
		});

		siteOverrideSnippetInput.addEventListener("input", () => {
			void refreshUserScriptWarning();
		});

		siteOverrideEnabledInput.addEventListener("change", () => {
			void refreshUserScriptWarning();
		});

		toggleSiteOverrideEditorButton.addEventListener("click", () => {
			setSiteOverrideEditorVisible(!isSiteOverrideEditorVisible());
		});
	}

	async function initializeSiteOverridePanel(): Promise<void> {
		popupState.activeSite = await getActiveSiteContext();
		popupState.userScriptStatus = await detectUserScriptStatus();

		if (!popupState.activeSite) {
			renderSiteOverrideUnavailable();
			return;
		}

		siteOverrideSiteLabel!.textContent = `Saved on this device for ${popupState.activeSite.hostname} and not included in exports. Script side effects require a page reload to undo.`;
		popupState.pickedSelection = await loadSiteSelection(popupState.activeSite.hostname);
		const override = await loadSiteOverride(popupState.activeSite.hostname);
		hydrateSiteOverridePanel(override, popupState.pickedSelection);
	}

	function updateDevBuildRibbon(): void {
		if (!devBuildRibbon) {
			return;
		}

		if (AdCheckShared.IS_DEV_BUILD) {
			devBuildRibbon.classList.remove("is-hidden");
			return;
		}

		devBuildRibbon.remove();
	}

	function renderPopupVersion(): void {
		if (!popupVersion) {
			return;
		}

		const version = chrome.runtime?.getManifest?.()?.version?.trim() ?? "";
		if (!version) {
			popupVersion.classList.add("is-hidden");
			popupVersionDivider?.classList.add("is-hidden");
			return;
		}

		popupVersion.textContent = `v${version}`;
		popupVersion.classList.remove("is-hidden");
		popupVersionDivider?.classList.remove("is-hidden");
	}

	async function renderWidgetShortcut(): Promise<void> {
		if (!widgetShortcutControl || !widgetShortcutKey) {
			return;
		}

		let shortcut = "";
		let supported = false;
		try {
			if (typeof chrome.commands?.getAll === "function") {
				const commands = await chrome.commands.getAll();
				const toggleCommand = commands.find((command) => command.name === "toggle-widget");
				shortcut = toggleCommand?.shortcut?.trim() ?? "";
				supported = true;
			}
		} catch {
			// Fall back to asking the background service worker.
		}

		if (!supported) {
			try {
				const response = (await chrome.runtime.sendMessage({
					type: "GET_WIDGET_SHORTCUT",
				} satisfies AdCheckShared.RuntimeMessage)) as { ok?: boolean; shortcut?: string } | undefined;
				if (response?.ok) {
					shortcut = response.shortcut?.trim() ?? "";
					supported = true;
				}
			} catch {
				// Leave control hidden if commands API is unavailable.
			}
		}

		if (!supported) {
			widgetShortcutControl.classList.add("is-hidden");
			return;
		}

		widgetShortcutControl.classList.remove("is-hidden");
		widgetShortcutKey.textContent = shortcut || "Not set";
		widgetShortcutKey.classList.toggle("is-unset", !shortcut);
		if (changeShortcutButton) {
			changeShortcutButton.textContent = shortcut ? "Change" : "Set shortcut";
		}
	}

	function setSavedSettingsSnapshot(settings: Settings): void {
		popupState.savedSettings = AdCheckShared.mergeSettings(settings);
		popupState.savedSettingsSnapshot = serializeSettings(popupState.savedSettings);
		updateUnsavedChangesIndicator();
	}

	function hasUnsavedChanges(): boolean {
		if (!popupState.savedSettingsSnapshot) {
			return false;
		}
		return serializeSettings(collectSettingsFromForm()) !== popupState.savedSettingsSnapshot;
	}

	function updateUnsavedChangesIndicator(): void {
		if (!saveButton) {
			return;
		}

		const dirty = hasUnsavedChanges();
		saveButton.classList.toggle("is-dirty", dirty);
		saveButton.dataset.dirty = dirty ? "true" : "false";
		saveButton.textContent = dirty ? "Save settings •" : "Save settings";

		if (unsavedChangesBanner) {
			unsavedChangesBanner.classList.toggle("is-hidden", !dirty);
		}
		if (unsavedChangesHint) {
			const isMac = /mac/i.test(navigator.platform || navigator.userAgent);
			unsavedChangesHint.textContent = dirty
				? `Unsaved changes · Press ${isMac ? "⌘S" : "Ctrl+S"} to save`
				: "";
		}
	}

	function renderSiteOverrideUnavailable(): void {
		if (!siteOverrideSiteLabel || !siteOverrideSelectionLabel || !toggleSiteOverrideEditorButton) {
			return;
		}

		siteOverrideSiteLabel.textContent =
			"Open a normal http or https page to save a site-specific override.";
		siteOverrideSelectionLabel.textContent = "Site overrides are unavailable on this tab.";
		void refreshUserScriptWarning();
		toggleSiteOverrideEditorButton.disabled = true;
		if (pickSiteElementButton) {
			pickSiteElementButton.disabled = true;
		}
		if (clearSiteSelectionButton) {
			clearSiteSelectionButton.disabled = true;
		}
		if (siteOverrideEnabledInput) {
			siteOverrideEnabledInput.disabled = true;
		}
		if (siteOverridePlacementSelect) {
			siteOverridePlacementSelect.disabled = true;
		}
		if (siteOverrideSnippetInput) {
			siteOverrideSnippetInput.disabled = true;
		}
		if (saveSiteOverrideButton) {
			saveSiteOverrideButton.disabled = true;
		}
		if (deleteSiteOverrideButton) {
			deleteSiteOverrideButton.disabled = true;
		}
	}

	function hydrateSiteOverridePanel(
		override: SiteOverrideRule | null,
		selection: SitePickerSelection | null,
	): void {
		if (!siteOverrideEnabledInput || !siteOverridePlacementSelect || !siteOverrideSnippetInput) {
			return;
		}

		siteOverrideEnabledInput.checked = override?.enabled ?? true;
		siteOverridePlacementSelect.value = override?.placement ?? "afterend";
		siteOverrideSnippetInput.value = override?.htmlSnippet ?? "";
		renderPickedSelection(selection ?? selectorToSelection(override?.selector ?? ""));
		setSiteOverrideEditorVisible(false); // always start collapsed, like other sections
		void refreshUserScriptWarning();
	}

	function renderPickedSelection(selection: SitePickerSelection | null): void {
		if (!siteOverrideSelectionLabel) {
			return;
		}

		if (!selection || !selection.selector) {
			siteOverrideSelectionLabel.textContent = "No element selected yet.";
			siteOverrideSelectionLabel.removeAttribute("data-has-selection");
			return;
		}

		const targetLabel = selection.tagName ? `${selection.tagName} at ` : "";
		const dimensions = selection.dimensionsLabel ? ` (${selection.dimensionsLabel})` : "";
		const selectorText = `${targetLabel}${selection.selector}${dimensions}`;
		siteOverrideSelectionLabel.setAttribute("data-has-selection", "true");
		siteOverrideSelectionLabel.innerHTML = `<code class="adcheck-selection-code">${escapeHtml(selectorText)}</code>`;
	}

	async function startSiteElementPicker(): Promise<void> {
		if (!popupState.activeSite) {
			return;
		}

		const activeTab = await getActiveTab();
		if (!activeTab?.id) {
			showStatus("Active tab is unavailable.");
			return;
		}

		try {
			await chrome.tabs.sendMessage(activeTab.id, {
				type: "START_SITE_PICKER",
			} satisfies AdCheckShared.RuntimeMessage);
			showStatus("Picker is armed. Click the page element, then reopen AdCheck.");
			window.close();
		} catch {
			showStatus("Reload the page once, then try the picker again.");
		}
	}

	async function clearSiteSelection(): Promise<void> {
		if (!popupState.activeSite) {
			return;
		}

		popupState.pickedSelection = null;
		await chrome.storage.local.remove(
			AdCheckShared.sitePickSelectionStorageKey(popupState.activeSite.hostname),
		);
		renderPickedSelection(null);
		showStatus("Selection cleared.");
	}

	async function saveSiteOverride(): Promise<void> {
		if (
			!popupState.activeSite ||
			!siteOverrideEnabledInput ||
			!siteOverridePlacementSelect ||
			!siteOverrideSnippetInput
		) {
			return;
		}

		popupState.pickedSelection = await loadSiteSelection(popupState.activeSite.hostname);
		const overrides = await loadSiteOverrides();
		const hostname = popupState.activeSite.hostname;
		const existingOverride = overrides.find((entry) => entry.hostname === hostname);
		const enabled = siteOverrideEnabledInput.checked;
		// A fresh pick wins; otherwise keep the element the saved override already targets,
		// so toggling or editing the snippet does not require re-picking.
		const selector = popupState.pickedSelection?.selector?.trim() || existingOverride?.selector || "";
		const htmlSnippet = siteOverrideSnippetInput.value.trim() || (enabled ? "" : existingOverride?.htmlSnippet ?? "");

		if (!selector || !htmlSnippet) {
			if (!enabled && !existingOverride) {
				showStatus("Override is off. Nothing is saved for this website.");
				return;
			}
			showStatus(!selector ? "Pick a page element first." : "Paste the tag snippet before saving.");
			return;
		}

		await refreshUserScriptWarning();

		const nextOverride: SiteOverrideRule = {
			hostname,
			selector,
			placement: AdCheckShared.normalizePlacement(siteOverridePlacementSelect.value),
			htmlSnippet,
			enabled,
			updatedAt: Date.now(),
		};

		const remainingOverrides = overrides.filter(
			(entry) => entry.hostname !== nextOverride.hostname,
		);
		remainingOverrides.unshift(nextOverride);
		await chrome.storage.local.set({
			[AdCheckShared.SITE_OVERRIDE_STORAGE_KEY]: remainingOverrides,
		});

		renderPickedSelection(popupState.pickedSelection ?? selectorToSelection(selector));
		showStatus(
			!enabled
				? "Site override turned off for this website."
				: hasInlineScript(htmlSnippet) && popupState.userScriptStatus?.available === false
				? "Saved, but inline scripts still need the user-script permission warning resolved below."
				: "Site override saved for this website.",
		);
	}

	async function deleteSiteOverride(): Promise<void> {
		if (
			!popupState.activeSite ||
			!siteOverrideEnabledInput ||
			!siteOverridePlacementSelect ||
			!siteOverrideSnippetInput
		) {
			return;
		}

		const overrides = await loadSiteOverrides();
		const remainingOverrides = overrides.filter(
			(entry) => entry.hostname !== popupState.activeSite?.hostname,
		);
		await chrome.storage.local.set({
			[AdCheckShared.SITE_OVERRIDE_STORAGE_KEY]: remainingOverrides,
		});

		siteOverrideEnabledInput.checked = true;
		siteOverridePlacementSelect.value = "afterend";
		siteOverrideSnippetInput.value = "";
		void refreshUserScriptWarning();
		showStatus("Site override deleted.");
	}

	async function getActiveSiteContext(): Promise<ActiveSiteContext | null> {
		const activeTab = await getActiveTab();
		if (!activeTab?.id || !activeTab.url) {
			return null;
		}

		try {
			const url = new URL(activeTab.url);
			if (url.protocol !== "http:" && url.protocol !== "https:") {
				return null;
			}

			return {
				hostname: url.hostname.toLowerCase(),
				url: url.href,
				tabId: activeTab.id,
			};
		} catch {
			return null;
		}
	}

	async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
		const [activeTab] = await chrome.tabs.query({
			active: true,
			currentWindow: true,
		});
		return activeTab ?? null;
	}

	async function loadSiteOverrides(): Promise<SiteOverrideRule[]> {
		const result = await chrome.storage.local.get(AdCheckShared.SITE_OVERRIDE_STORAGE_KEY);
		return AdCheckShared.normalizeSiteOverrides(
			result[AdCheckShared.SITE_OVERRIDE_STORAGE_KEY] as SiteOverrideRule[] | undefined,
		);
	}

	async function loadSiteOverride(hostname: string): Promise<SiteOverrideRule | null> {
		const overrides = await loadSiteOverrides();
		return AdCheckShared.findSiteOverrideForHostname(overrides, hostname);
	}

	async function loadSiteSelection(hostname: string): Promise<SitePickerSelection | null> {
		const result = await chrome.storage.local.get(
			AdCheckShared.sitePickSelectionStorageKey(hostname),
		);
		const selection = result[AdCheckShared.sitePickSelectionStorageKey(hostname)] as
			| SitePickerSelection
			| undefined;
		if (!selection || typeof selection.selector !== "string") {
			return null;
		}

		return selection;
	}

	async function refreshUserScriptWarning(): Promise<void> {
		popupState.userScriptStatus = await detectUserScriptStatus();
		renderUserScriptWarning();
	}

	function renderUserScriptWarning(): void {
		if (!siteOverridePermissionMessage) {
			return;
		}

		const hasInlineScriptSnippet = hasInlineScript(
			siteOverrideSnippetInput?.value ?? "",
		);
		const isPermissionUnavailable = popupState.userScriptStatus?.available === false;
    const globalWarning = document.getElementById("globalPermissionWarning");
    if (globalWarning) globalWarning.textContent = isPermissionUnavailable && collectSettingsFromForm().windowGlobals.length ? (popupState.userScriptStatus?.message ?? "Window global inspection requires Allow User Scripts.") : "";

		siteOverridePermissionMessage.classList.remove("is-warning");

		if ((!hasInlineScriptSnippet && collectSettingsFromForm().windowGlobals.length === 0) || !isPermissionUnavailable) {
			siteOverridePermissionMessage.classList.add("is-hidden");
			siteOverridePermissionMessage.textContent = "";
			return;
		}

		siteOverridePermissionMessage.classList.remove("is-hidden");
		siteOverridePermissionMessage.classList.add("is-warning");
		siteOverridePermissionMessage.textContent =
		popupState.userScriptStatus?.message ||
			"This override includes inline script blocks. Enable Allow User Scripts in AdCheck's extension details so the inline loader code can run.";
	}

	function hasInlineScript(...snippets: string[]): boolean {
		return snippets.some((htmlSnippet) => /<script\b(?![^>]*\bsrc=)[^>]*>/i.test(htmlSnippet));
	}

	async function detectUserScriptStatus(): Promise<UserScriptStatus> {
		const chromeMajorVersion = parseChromeMajorVersion();

		try {
			const response = (await chrome.runtime.sendMessage({
				type: "GET_USER_SCRIPT_STATUS",
			} satisfies AdCheckShared.RuntimeMessage)) as
				| { ok: boolean; status?: UserScriptStatus }
				| undefined;

			if (response?.ok && response.status) {
				return response.status;
			}
		} catch {
			// Fall back to the local probe below.
		}

		try {
			await chrome.userScripts.getScripts();
			return {
				available: true,
				chromeMajorVersion,
				message: "",
			};
		} catch {
			if (chromeMajorVersion !== null && chromeMajorVersion >= 138) {
				return {
					available: false,
					chromeMajorVersion,
					message:
						"This override includes inline script blocks. Enable Allow User Scripts in AdCheck's extension details and reload the extension so the inline loader code can run.",
				};
			}

			return {
				available: false,
				chromeMajorVersion,
				message:
					"This override includes inline script blocks. Enable Developer mode or update Chrome so the inline loader code can run.",
			};
		}
	}

	function parseChromeMajorVersion(): number | null {
		const match = navigator.userAgent.match(/(Chrome|Chromium)\/([0-9]+)/);
		if (!match) {
			return null;
		}

		const parsed = Number.parseInt(match[2], 10);
		return Number.isFinite(parsed) ? parsed : null;
	}

	function selectorToSelection(selector: string): SitePickerSelection | null {
		const trimmed = selector.trim();
		if (!trimmed || !popupState.activeSite) {
			return null;
		}

		return {
			hostname: popupState.activeSite.hostname,
			selector: trimmed,
			tagName: "",
			dimensionsLabel: "",
			updatedAt: Date.now(),
		};
	}

	interface FormFocusState {
		sectionKey: string;
		kind:
			| "accordion"
			| "section-value"
			| "section-label"
			| "wg-path"
			| "wg-bundle"
			| "wg-label"
			| "blocked-toggle"
			| "blocked-enabled"
			| "blocked-value";
		rowIndex: number;
		rowIdentity: string;
		selectionStart: number | null;
		selectionEnd: number | null;
	}

	function captureFormUiState(): { expandedSections: Set<string>; focus: FormFocusState | null } {
		const expandedSections = new Set<string>();
		if (!formRoot) {
			return { expandedSections, focus: null };
		}

		for (const section of Array.from(formRoot.querySelectorAll<HTMLElement>(".adcheck-config-section.is-expanded"))) {
			const key = section.dataset.section;
			if (key) {
				expandedSections.add(key);
			}
		}

		const active = document.activeElement;
		if (!(active instanceof HTMLElement) || !formRoot.contains(active)) {
			return { expandedSections, focus: null };
		}

		const sectionEl = active.closest<HTMLElement>("[data-section]");
		const sectionKey = sectionEl?.dataset.section ?? "";
		if (!sectionEl || !sectionKey) {
			return { expandedSections, focus: null };
		}

		const selectionStart = active instanceof HTMLInputElement ? active.selectionStart : null;
		const selectionEnd = active instanceof HTMLInputElement ? active.selectionEnd : null;

		if (active.hasAttribute("data-accordion-toggle")) {
			return { expandedSections, focus: { sectionKey, kind: "accordion", rowIndex: 0, rowIdentity: "", selectionStart, selectionEnd } };
		}
		if (active.id === "blockedRoutesToggle") {
			return { expandedSections, focus: { sectionKey, kind: "blocked-toggle", rowIndex: 0, rowIdentity: "", selectionStart, selectionEnd } };
		}
		if (active.hasAttribute("data-section-key") || active.hasAttribute("data-section-label")) {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-entry-row"));
			const rowEl = active.closest<HTMLElement>(".adcheck-entry-row");
			const rowIndex = rowEl ? Math.max(0, rows.indexOf(rowEl)) : 0;
			const rowIdentity = rowEl?.querySelector<HTMLInputElement>("[data-section-key]")?.value.trim() ?? "";
			const kind = active.hasAttribute("data-section-key") ? "section-value" : "section-label";
			return { expandedSections, focus: { sectionKey, kind, rowIndex, rowIdentity, selectionStart, selectionEnd } };
		}
		if (active.hasAttribute("data-wg-path") || active.hasAttribute("data-wg-bundle") || active.hasAttribute("data-wg-label")) {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-wg-entry-row"));
			const rowEl = active.closest<HTMLElement>(".adcheck-wg-entry-row");
			const rowIndex = rowEl ? Math.max(0, rows.indexOf(rowEl)) : 0;
			const rowIdentity = rowEl?.querySelector<HTMLInputElement>("[data-wg-path]")?.value.trim() ?? "";
			const kind = active.hasAttribute("data-wg-path")
				? "wg-path"
				: active.hasAttribute("data-wg-bundle")
					? "wg-bundle"
					: "wg-label";
			return { expandedSections, focus: { sectionKey, kind, rowIndex, rowIdentity, selectionStart, selectionEnd } };
		}
		if (active.hasAttribute("data-blocked-route-value") || active.hasAttribute("data-blocked-route-enabled")) {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-blocked-route-row"));
			const rowEl = active.closest<HTMLElement>(".adcheck-blocked-route-row");
			const rowIndex = rowEl ? Math.max(0, rows.indexOf(rowEl)) : 0;
			const rowIdentity = rowEl?.querySelector<HTMLInputElement>("[data-blocked-route-value]")?.value.trim() ?? "";
			const kind = active.hasAttribute("data-blocked-route-value") ? "blocked-value" : "blocked-enabled";
			return { expandedSections, focus: { sectionKey, kind, rowIndex, rowIdentity, selectionStart, selectionEnd } };
		}

		return { expandedSections, focus: null };
	}

	function restoreFormUiState(uiState: { expandedSections: Set<string>; focus: FormFocusState | null }): void {
		if (!formRoot) {
			return;
		}

		for (const key of uiState.expandedSections) {
			expandSection(key);
		}

		const focus = uiState.focus;
		if (!focus) {
			return;
		}
		const sectionEl = formRoot.querySelector<HTMLElement>(`[data-section="${focus.sectionKey}"]`);
		if (!sectionEl) {
			return;
		}

		const pickRow = (rows: HTMLElement[], valueSelector: string): HTMLElement | undefined => {
			if (focus.rowIdentity) {
				const matched = rows.find(
					(row) => row.querySelector<HTMLInputElement>(valueSelector)?.value.trim() === focus.rowIdentity,
				);
				if (matched) {
					return matched;
				}
			}
			return rows[Math.min(focus.rowIndex, rows.length - 1)];
		};

		let target: HTMLElement | null = null;
		if (focus.kind === "accordion") {
			target = sectionEl.querySelector<HTMLElement>("[data-accordion-toggle]");
		} else if (focus.kind === "blocked-toggle") {
			target = sectionEl.querySelector<HTMLElement>("#blockedRoutesToggle");
		} else if (focus.kind === "section-value" || focus.kind === "section-label") {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-entry-row"));
			const row = pickRow(rows, "[data-section-key]");
			target = row?.querySelector<HTMLElement>(focus.kind === "section-value" ? "[data-section-key]" : "[data-section-label]") ?? null;
		} else if (focus.kind === "wg-path" || focus.kind === "wg-bundle" || focus.kind === "wg-label") {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-wg-entry-row"));
			const row = pickRow(rows, "[data-wg-path]");
			const selector = focus.kind === "wg-path" ? "[data-wg-path]" : focus.kind === "wg-bundle" ? "[data-wg-bundle]" : "[data-wg-label]";
			target = row?.querySelector<HTMLElement>(selector) ?? null;
		} else if (focus.kind === "blocked-value" || focus.kind === "blocked-enabled") {
			const rows = Array.from(sectionEl.querySelectorAll<HTMLElement>(".adcheck-blocked-route-row"));
			const row = pickRow(rows, "[data-blocked-route-value]");
			target = row?.querySelector<HTMLElement>(focus.kind === "blocked-value" ? "[data-blocked-route-value]" : "[data-blocked-route-enabled]") ?? null;
		}

		if (target) {
			target.focus({ preventScroll: true });
			if (
				target instanceof HTMLInputElement &&
				target.type === "text" &&
				focus.selectionStart !== null &&
				focus.selectionEnd !== null
			) {
				try {
					target.setSelectionRange(focus.selectionStart, focus.selectionEnd);
				} catch {
					// Ignore inputs that do not support selection ranges.
				}
			}
		}
	}

	function renderSettingsForm(settings: Settings): void {
		if (!formRoot || !enabledToggle || !popupStateLabel) {
			return;
		}

		const previousUiState = captureFormUiState();
		popupState.currentSettings = settings;
		enabledToggle.checked = settings.enabled;
		popupStateLabel.textContent = settings.enabled ? "AdCheck Active" : "AdCheck Paused";

		// Insert the window globals section between "attributes" and "cookies".
		const INSERT_AFTER_KEY = "attributes";
		const allSections = AdCheckShared.SETTINGS_SECTIONS;
		const insertIndex = allSections.findIndex((s) => s.key === INSERT_AFTER_KEY);
		const before = allSections.slice(0, insertIndex + 1);
		const after = allSections.slice(insertIndex + 1);
		const localStorageIndex = after.findIndex((s) => s.key === "localStorageKeys");
		const beforeBlockedRoutes = after.slice(0, localStorageIndex + 1);
		const afterBlockedRoutes = after.slice(localStorageIndex + 1);
		const windowGlobalsSection = renderWindowGlobalsSection(settings);
		const blockedRoutesSection = renderBlockedRoutesSection(settings);
		formRoot.innerHTML =
			before.map((s) => renderSection(s, settings)).join("") +
			windowGlobalsSection + '<p id="globalPermissionWarning" role="alert"></p>' +
			beforeBlockedRoutes.map((s) => renderSection(s, settings)).join("") +
			blockedRoutesSection +
			afterBlockedRoutes.map((s) => renderSection(s, settings)).join("");

		void refreshBlockingStatus();
		void refreshUserScriptWarning();
		bindSectionActions();
		bindBlockedRouteActions();
		bindWindowGlobalsActions();
		restoreFormUiState(previousUiState);
		formRoot.oninput = (event) => {
			popupState.formEditRevision++;
			const target = event.target as HTMLElement | null;
			if (target instanceof HTMLInputElement && (target.hasAttribute("data-wg-path") || target.hasAttribute("data-section-key"))) target.title = target.value;
			renderUserScriptWarning();
			updateUnsavedChangesIndicator();
		};
		formRoot.onchange = () => {
			popupState.formEditRevision++;
			renderUserScriptWarning();
			updateUnsavedChangesIndicator();
		};
		renderIgnoreSiteControl(settings);
	}

	function renderIgnoreSiteControl(settings: Settings): void {
		if (!ignoreSiteControl || !ignoreSiteToggle || !ignoreSiteLabel) {
			return;
		}

		const activeSite = popupState.activeSite;
		if (!activeSite) {
			ignoreSiteLabel.textContent = "Current site unavailable";
			ignoreSiteToggle.checked = false;
			ignoreSiteToggle.disabled = true;
			ignoreSiteControl.title = "Open a normal http or https page to ignore this site.";
			ignoreSiteControl.setAttribute("aria-disabled", "true");
			ignoreSiteControl.dataset.state = "unavailable";
			return;
		}

		const hostname = activeSite.hostname;
		const ignoredEntry = settings.ignoredDomains.find((entry) =>
			AdCheckShared.matchesIgnoredDomain(entry, hostname, activeSite.url),
		);
		const exactIgnored = settings.ignoredDomains.some(
			(entry) => isExactIgnoredDomain(entry, hostname),
		);
		const isManagedByPattern = Boolean(ignoredEntry) && !exactIgnored;

		ignoreSiteLabel.textContent = hostname;
		ignoreSiteToggle.checked = Boolean(ignoredEntry);
		ignoreSiteToggle.disabled = isManagedByPattern;
		ignoreSiteControl.title = isManagedByPattern
			? `Ignored by pattern: ${ignoredEntry}`
			: `Ignore ${hostname}`;
		ignoreSiteControl.setAttribute("aria-disabled", isManagedByPattern ? "true" : "false");
		ignoreSiteControl.dataset.state = isManagedByPattern ? "pattern-locked" : "interactive";
		ignoreSiteToggle.dataset.exactIgnored = exactIgnored ? "true" : "false";
		ignoreSiteToggle.dataset.ignoredEntry = ignoredEntry ?? "";
	}

	async function persistIgnoreSiteState(): Promise<void> {
		if (!ignoreSiteToggle || !popupState.activeSite) {
			return;
		}

		const activeSite = popupState.activeSite;
		const hostname = activeSite.hostname;
		const settings = collectSettingsFromForm();
		const ignoredEntry = settings.ignoredDomains.find((entry) =>
			AdCheckShared.matchesIgnoredDomain(entry, hostname, activeSite.url),
		);
		const exactIgnored = settings.ignoredDomains.some(
			(entry) => isExactIgnoredDomain(entry, hostname),
		);

		if (ignoreSiteToggle.checked) {
			if (!ignoredEntry) {
				settings.ignoredDomains = [...settings.ignoredDomains, hostname];
			}
			await persistSettings(settings, `${hostname} added to ignored domains.`);
			return;
		}

		if (exactIgnored) {
			settings.ignoredDomains = settings.ignoredDomains.filter(
				(entry) => !isExactIgnoredDomain(entry, hostname),
			);
			await persistSettings(settings, `${hostname} removed from ignored domains.`);
			return;
		}

		ignoreSiteToggle.checked = true;
		showStatus(
			ignoredEntry
				? `This site is already ignored by ${ignoredEntry}. Remove that rule in Ignored domains to re-enable it.`
				: "This site is already ignored.",
		);
	}

	function isExactIgnoredDomain(entry: string, hostname: string): boolean {
		return !AdCheckShared.parseIgnoredDomainRegex(entry) &&
			AdCheckShared.normalizeIgnoredDomain(entry) === hostname;
	}

	// TODO 6: Move this to either separate file or better integrate the html with the TS stringliterals aren't great for this
	function renderSection(section: SettingsSection, settings: Settings): string {
		const values = settings[section.key];
		// Always start collapsed on open — user clicks to expand
		const startExpanded = false;
		const rows = (values.length > 0 ? values : [""])
			.map((value) => renderEntryRow(section, value, settings))
			.join("");

		const itemCount = values.filter((v) => v.trim() !== "").length;
		const countBadge =
			itemCount > 0 ? `<span class="adcheck-section-count">${itemCount}</span>` : "";

		return `
      <section class="adcheck-config-section${startExpanded ? " is-expanded" : ""}" data-section="${section.key}">
        <div class="adcheck-config-section-header adcheck-section-accordion-header" data-accordion-toggle="${section.key}" role="button" tabindex="0" aria-expanded="${startExpanded}">
          <div class="adcheck-section-header-left">
            <div class="adcheck-section-title-row">
              <p class="adcheck-section-title">${escapeHtml(section.title)}</p>
              ${countBadge}
            </div>
            <p class="adcheck-section-copy">${escapeHtml(section.description)}</p>
          </div>
          <div class="adcheck-section-header-right">
            <button class="adcheck-add-button" type="button" data-add-row="${section.key}">Add</button>
            <span class="adcheck-section-chevron" aria-hidden="true">›</span>
          </div>
        </div>
        <div class="adcheck-entry-list${startExpanded ? "" : " is-hidden"}" data-entry-list="${section.key}">
          ${rows}
        </div>
      </section>
    `;
	}

	function bindSectionActions(): void {
		if (!formRoot) {
			return;
		}

		for (const button of Array.from(
			formRoot.querySelectorAll<HTMLButtonElement>("[data-add-row]"),
		)) {
			button.addEventListener("click", (event) => {
				// Prevent the click from bubbling to the accordion header
				event.stopPropagation();
				const sectionKey = button.dataset.addRow ?? "";
				// Expand the section when adding a row
				expandSection(sectionKey);
				addRow(sectionKey);
			});
		}

		for (const button of Array.from(
			formRoot.querySelectorAll<HTMLButtonElement>("[data-remove-row]"),
		)) {
			button.addEventListener("click", () => {
				removeRow(button);
			});
		}

		for (const header of Array.from(
			formRoot.querySelectorAll<HTMLElement>("[data-accordion-toggle]"),
		)) {
			const toggleFn = (event: Event) => {
				// Don't toggle when clicking the Add button inside the header
				if ((event.target as HTMLElement).closest(".adcheck-add-button")) {
					return;
				}
				const sectionKey = header.dataset.accordionToggle ?? "";
				toggleSection(sectionKey);
			};
			header.addEventListener("click", toggleFn);
			header.addEventListener("keydown", (event: KeyboardEvent) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					toggleFn(event);
				}
			});
		}
	}

	function toggleSection(sectionKey: string): void {
		if (!formRoot) return;
		const section = formRoot.querySelector<HTMLElement>(`[data-section="${sectionKey}"]`);
		if (!section) return;
		const isExpanded = section.classList.contains("is-expanded");
		if (isExpanded) {
			collapseSection(sectionKey);
		} else {
			expandSection(sectionKey);
		}
	}

	function expandSection(sectionKey: string): void {
		if (!formRoot) return;
		const section = formRoot.querySelector<HTMLElement>(`[data-section="${sectionKey}"]`);
		if (!section) return;
		section.classList.add("is-expanded");
		const list = section.querySelector<HTMLElement>(`[data-entry-list="${sectionKey}"]`);
		list?.classList.remove("is-hidden");
		const header = section.querySelector<HTMLElement>("[data-accordion-toggle]");
		header?.setAttribute("aria-expanded", "true");
	}

	function collapseSection(sectionKey: string): void {
		if (!formRoot) return;
		const section = formRoot.querySelector<HTMLElement>(`[data-section="${sectionKey}"]`);
		if (!section) return;
		section.classList.remove("is-expanded");
		const list = section.querySelector<HTMLElement>(`[data-entry-list="${sectionKey}"]`);
		list?.classList.add("is-hidden");
		const header = section.querySelector<HTMLElement>("[data-accordion-toggle]");
		header?.setAttribute("aria-expanded", "false");
	}

	function addRow(sectionKey: string): void {
		if (!formRoot) {
			return;
		}

		const list = formRoot.querySelector<HTMLElement>(`[data-entry-list="${sectionKey}"]`);
		if (!list) {
			return;
		}

		const section = AdCheckShared.SETTINGS_SECTIONS.find((entry) => entry.key === sectionKey);
		if (!section) {
			return;
		}

		const template = document.createElement("div");
		template.innerHTML = renderEntryRow(section, "", null);
		const wrapper = template.firstElementChild as HTMLDivElement | null;
		if (!wrapper) {
			return;
		}

		list.appendChild(wrapper);
		wrapper.querySelector<HTMLInputElement>(".adcheck-entry-input")?.focus();
		wrapper.querySelector<HTMLButtonElement>("[data-remove-row]")?.addEventListener("click", () => {
			removeRow(wrapper.querySelector<HTMLButtonElement>("[data-remove-row]"));
		});
	}

	function renderEntryRow(section: SettingsSection, value: string, settings: Settings | null): string {
		const labeled = AdCheckShared.isLabeledSection(section.key);
		const name = labeled && settings ? settings.displayNames[section.key]?.[value] ?? "" : "";
		return `
      <div class="adcheck-entry-row${labeled ? " has-display-name" : ""}">
        <input
          class="adcheck-entry-input"
          type="text"
          value="${escapeHtml(value)}"
          title="${escapeHtml(value)}"
          placeholder="${escapeHtml(section.placeholder)}"
          data-section-key="${section.key}"
        />
        <button class="adcheck-row-remove" type="button" data-remove-row="${section.key}" aria-label="Remove ${escapeHtml(section.title)} item">×</button>
        ${labeled ? `<input
          class="adcheck-entry-input adcheck-entry-display-name"
          type="text"
          value="${escapeHtml(name)}"
          placeholder="Display name (optional)"
          aria-label="Display name shown in the widget"
          data-section-label="${section.key}"
        />` : ""}
      </div>
    `;
	}

	function removeRow(button: HTMLButtonElement | null): void {
		if (!button) {
			return;
		}

		const row = button.closest(".adcheck-entry-row");
		const list = button.closest(".adcheck-entry-list");
		row?.remove();

		if (list && list.children.length === 0) {
			addRow(button.dataset.removeRow ?? "");
		}
		popupState.formEditRevision++;
		updateUnsavedChangesIndicator();
	}

	async function saveSettings(): Promise<void> {
		const settings = collectSettingsFromForm();
		await persistSettings(settings, "Settings saved.");
	}

	async function persistEnabledState(): Promise<void> {
		const settings = collectSettingsFromForm();
		await persistSettings(settings, settings.enabled ? "AdCheck enabled." : "AdCheck disabled.");
	}

	function persistSettings(settings: Settings, message: string): Promise<void> {
		const editRevisionAtStart = popupState.formEditRevision;
		const run = persistSettingsQueue.then(async () => {
			try {
				await chrome.storage.sync.set({
					[AdCheckShared.STORAGE_KEY]: settings,
				});
				await chrome.runtime.sendMessage({
					type: "SYNC_ACTION_STATE",
				} satisfies AdCheckShared.RuntimeMessage);
				if (popupState.formEditRevision === editRevisionAtStart) {
					renderSettingsForm(settings);
				} else {
					popupState.currentSettings = settings;
				}
				setSavedSettingsSnapshot(settings);
				if (!popupState.importDraftDirty) {
					populateImportExportInput(settings);
				}
				showStatus(message);
			} catch (error: unknown) {
				if (isExtensionContextInvalidatedError(error)) {
					showStatus("Extension reloaded. Reopen the popup.");
					return;
				}

				throw error;
			}
		});
		persistSettingsQueue = run.catch(() => undefined);
		return run;
	}

	async function applyImportedSettings(): Promise<void> {
		if (!importExportInput) {
			return;
		}

		if (!isImportEditorVisible()) {
			setImportEditorVisible(true, true);
			showStatus("Paste JSON, then apply.");
			return;
		}

    const submittedText = importExportInput.value;
    const settings = parseBackup(submittedText);
    if (!settings) { showStatus("Invalid JSON settings."); return; }
    await persistSettings(settings, "Imported settings applied.");
    if (importExportInput.value === submittedText) {
      popupState.importDraftDirty = false;
      populateImportExportInput(settings);
    }
  }

  async function importSettingsFromFile(): Promise<void> {
    const file = importFileInput?.files?.[0];
    if (!file) return;
    const text = await file.text();
    importFileInput!.value = "";
    importExportInput!.value = text;
    popupState.importDraftDirty = true;
    setImportEditorVisible(true);
    previewBackup();
  }

  // Backups are the plain settings object; site overrides are never exported.
  function parseBackup(text: string): Settings | null {
    try {
      const raw = JSON.parse(text);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      return AdCheckShared.mergeSettings(raw);
    } catch { return null; }
  }

  function previewBackup(): void {
    const preview = document.getElementById("importPreview");
    const text = importExportInput?.value.trim() ?? "";
    if (preview) preview.textContent = !text || parseBackup(text) ? "" : "Invalid JSON settings.";
  }

  async function exportSettings(): Promise<void> {
    const serialized = serializeSettings(collectSettingsFromForm());
    importExportInput!.value = serialized;
    popupState.importDraftDirty = false;
    setImportEditorVisible(true);
    previewBackup();
    const url = URL.createObjectURL(new Blob([serialized], {type: "application/json"}));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "adcheck-settings.json"; anchor.click();
    URL.revokeObjectURL(url);
    showStatus("Settings exported.");
  }

	function collectSettingsFromForm(): Settings {
		const base = AdCheckShared.cloneDefaultSettings();

		if (enabledToggle) {
			base.enabled = enabledToggle.checked;
		}

		// Preserve widget state that is managed by the content script, not the
		// popup form. Without this, every save would reset the widget to open.
		if (popupState.currentSettings) {
			base.widgetCollapsed = popupState.currentSettings.widgetCollapsed;
			base.widgetSide = popupState.currentSettings.widgetSide;
			base.widgetTheme = popupState.currentSettings.widgetTheme;
		}

		const displayNames: Record<string, Record<string, string>> = {};
		for (const section of AdCheckShared.SETTINGS_SECTIONS) {
			const inputs = Array.from(
				document.querySelectorAll<HTMLInputElement>(`input[data-section-key="${section.key}"]`),
			);
			base[section.key] = AdCheckShared.normalizeEntries(
				inputs.map((input) => input.value),
				[],
			);
			if (!AdCheckShared.isLabeledSection(section.key)) {
				continue;
			}
			const names: Record<string, string> = {};
			for (const input of inputs) {
				const value = input.value.trim();
				const name = input.closest(".adcheck-entry-row")?.querySelector<HTMLInputElement>("[data-section-label]")?.value.trim() ?? "";
				if (value && name && !(value in names)) names[value] = name;
			}
			displayNames[section.key] = names;
		}
		base.displayNames = AdCheckShared.normalizeDisplayNames(displayNames, base);

		base.windowGlobals = collectWindowGlobalsFromForm();
		base.blockedRoutes = collectBlockedRoutesFromForm();
		base.blockedRoutesEnabled = collectBlockedRoutesEnabled();

		return base;
	}

	async function loadSettings(): Promise<Settings> {
		try {
			const result = await chrome.storage.sync.get(AdCheckShared.STORAGE_KEY);
			return AdCheckShared.mergeSettings(
				result[AdCheckShared.STORAGE_KEY] as Partial<Settings> | undefined,
			);
		} catch (error: unknown) {
			if (isExtensionContextInvalidatedError(error)) {
				showStatus("Extension reloaded. Reopen the popup.");
				return AdCheckShared.cloneDefaultSettings();
			}

			throw error;
		}
	}

	function showStatus(message: string): void {
		if (!statusMessage) {
			return;
		}

		statusMessage.textContent = message;
		window.setTimeout(() => {
			if (statusMessage.textContent === message) {
				statusMessage.textContent = "";
			}
		}, 1800);
	}

	function populateImportExportInput(settings: Settings): void {
		if (!importExportInput) {
			return;
		}

		importExportInput.value = serializeSettings(settings);
	}

	function serializeSettings(settings: Settings): string {
		return JSON.stringify(settings, null, 2);
	}

	function isExtensionContextInvalidatedError(error: unknown): boolean {
		return error instanceof Error && error.message.includes("Extension context invalidated");
	}

	function isImportEditorVisible(): boolean {
		return importExportEditor?.classList.contains("is-hidden") === false;
	}

	function setImportEditorVisible(isVisible: boolean, focusEditor = false): void {
		if (!importExportEditor || !toggleImportEditorButton) {
			return;
		}

		importExportEditor.classList.toggle("is-hidden", !isVisible);
		toggleImportEditorButton.textContent = isVisible ? "Hide editor" : "Show editor";

		if (isVisible && focusEditor) {
			importExportInput?.focus();
		}
	}

	function isSiteOverrideEditorVisible(): boolean {
		return siteOverrideEditor?.classList.contains("is-hidden") === false;
	}

	function setSiteOverrideEditorVisible(isVisible: boolean): void {
		if (!siteOverrideEditor || !toggleSiteOverrideEditorButton) {
			return;
		}

		siteOverrideEditor.classList.toggle("is-hidden", !isVisible);
		toggleSiteOverrideEditorButton.textContent = isVisible ? "Hide details" : "Show details";
	}

	function escapeHtml(value: string): string {
		return value
			.replaceAll("&", "&amp;")
			.replaceAll("<", "&lt;")
			.replaceAll(">", "&gt;")
			.replaceAll('"', "&quot;")
			.replaceAll("'", "&#39;");
	}

	// TODO 7: same as TODO 6
	function renderWindowGlobalsSection(settings: Settings): string {
		const entries = settings.windowGlobals;
		const startExpanded = false;
		const itemCount = entries.filter((entry) => entry.path.trim() !== "").length;
		const countBadge =
			itemCount > 0 ? `<span class="adcheck-section-count">${itemCount}</span>` : "";
		// Read directly from settings rather than querying the DOM, because the
		// form HTML hasn't been inserted yet at this point.
		const bundleOptions = settings.bundles.filter((b) => b.trim().length > 0);

		const rows = (entries.length > 0 ? entries : [{ path: "", awaitBundle: "" }])
			.map((entry, index) => `<div class="adcheck-wg-entry-row" data-wg-row="${index}">${renderWindowGlobalRowContent(entry, bundleOptions)}</div>`)
			.join("");

		return `
      <section class="adcheck-config-section${startExpanded ? " is-expanded" : ""}" data-section="windowGlobals">
        <div class="adcheck-config-section-header adcheck-section-accordion-header" data-accordion-toggle="windowGlobals" role="button" tabindex="0" aria-expanded="${startExpanded}">
          <div class="adcheck-section-header-left">
            <div class="adcheck-section-title-row">
              <p class="adcheck-section-title">Window globals</p>
              ${countBadge}
            </div>
            <p class="adcheck-section-copy">Read values from the page's window object. Optionally wait for a bundle to load first.</p>
          </div>
          <div class="adcheck-section-header-right">
            <button class="adcheck-add-button" type="button" data-wg-add>Add</button>
            <span class="adcheck-section-chevron" aria-hidden="true">›</span>
          </div>
        </div>
        <div class="adcheck-entry-list${startExpanded ? "" : " is-hidden"}" data-entry-list="windowGlobals">
          ${rows}
        </div>
      </section>
    `;
	}

	function renderBlockedRoutesSection(settings: Settings): string {
		const entries = settings.blockedRoutes;
		const enabledCount = entries.filter((entry) => entry.enabled && entry.value.trim().length > 0).length;
		const itemCount = entries.filter((entry) => entry.value.trim().length > 0).length;
		const countBadge = itemCount > 0 ? `<span class="adcheck-section-count">${enabledCount}/${itemCount}</span>` : "";

		return `
		  <section class="adcheck-config-section" data-section="blockedRoutes" id="blockedRoutesSection">
		    <div class="adcheck-config-section-header adcheck-section-accordion-header" data-accordion-toggle="blockedRoutes" role="button" tabindex="0" aria-expanded="false">
		      <div class="adcheck-section-header-left">
		        <div class="adcheck-section-title-row">
		          <p class="adcheck-section-title">Blocked routes</p>
		          ${countBadge}
		        </div>
		        <p class="adcheck-section-copy">Add endpoint names or regex patterns to cancel matching network requests. Toggle each rule individually or disable them all at once.</p>
		      </div>
		      <div class="adcheck-section-header-right">
		        <button class="adcheck-add-button" type="button" data-blocked-route-add>Add</button>
		        <span class="adcheck-section-chevron" aria-hidden="true">›</span>
		      </div>
		    </div>
		    <div class="adcheck-entry-list is-hidden" data-entry-list="blockedRoutes">
		      <div class="adcheck-blocked-routes-panel">
		        <div class="adcheck-blocked-routes-master">
		          <div>
		            <p class="adcheck-inline-field-label">Enable route blocking</p>
		            <p class="adcheck-field-help">Blocks matching requests (scripts, calls, images; never the page itself) on every site. Uncheck a rule to stop it. The switch takes effect immediately; rule edits apply when you Save. Pausing AdCheck or ignoring a site disables blocking there. Plain text is a Chrome URL filter (supports *, | and ^) and ignores case. For a regex, use /pattern/ (case-sensitive), /pattern/i, or regex:pattern (ignores case).</p>
                <p id="blockingStatus" role="status"></p>
		          </div>
		          <label class="adcheck-toggle adcheck-override-toggle" aria-label="Enable route blocking">
		            <input id="blockedRoutesToggle" type="checkbox" ${settings.blockedRoutesEnabled ? "checked" : ""} />
		            <span class="adcheck-toggle-track">
		              <span class="adcheck-toggle-thumb"></span>
		            </span>
		          </label>
		        </div>
		        <div class="adcheck-blocked-routes-list" id="blockedRoutesList">${renderBlockedRoutesRows(entries)}</div>
		      </div>
		    </div>
		  </section>
		`;
	}

	function renderBlockedRoutesRows(entries: BlockedRouteEntry[]): string {
		const rows = entries.length > 0 ? entries : [{ value: "", enabled: true }];
		return rows.map((entry, index) => renderBlockedRouteRow(entry, index)).join("");
	}

	function renderBlockedRouteRow(entry: BlockedRouteEntry, index: number): string {
		return `
		  <div class="adcheck-blocked-route-row" data-blocked-route-row="${index}">
		    <label class="adcheck-blocked-route-checkbox" aria-label="Enable blocked route">
		      <input type="checkbox" data-blocked-route-enabled ${entry.enabled ? "checked" : ""} />
		    </label>
		    <input class="adcheck-entry-input adcheck-blocked-route-input" type="text" value="${escapeHtml(entry.value)}" placeholder="e.g. ads.js or /ads\/|tracking/i" data-blocked-route-value />
		    <span data-blocked-route-status role="status">${entry.value.trim() ? "Checking…" : ""}</span>
            <button class="adcheck-row-remove" type="button" data-blocked-route-remove aria-label="Remove blocked route">×</button>
		  </div>
		`;
	}

	function bindBlockedRouteActions(): void {
		const blockedRoutesList = getBlockedRoutesList();
		if (!blockedRoutesList) {
			return;
		}

    // The master toggle applies instantly and saves only its own value, so any other
    // unsaved edits in the form stay unsaved.
    const toggle = document.getElementById("blockedRoutesToggle") as HTMLInputElement | null;
    if (toggle) toggle.onchange = () => { void setRouteBlockingEnabled(toggle); };
		const addButton = formRoot?.querySelector<HTMLButtonElement>("[data-blocked-route-add]");
		if (addButton) {
			addButton.addEventListener("click", (event) => {
				event.stopPropagation();
				expandSection("blockedRoutes");
				addBlockedRouteRow();
			});
		}

		for (const row of Array.from(blockedRoutesList.querySelectorAll<HTMLElement>(".adcheck-blocked-route-row"))) {
			bindBlockedRouteRow(row);
		}
	}

	function bindBlockedRouteRow(row: HTMLElement): void {
		const enabledInput = row.querySelector<HTMLInputElement>("[data-blocked-route-enabled]");
		enabledInput?.addEventListener("change", () => {
			persistBlockedRoutesState();
			updateUnsavedChangesIndicator();
		});

		const valueInput = row.querySelector<HTMLInputElement>("[data-blocked-route-value]");
		valueInput?.addEventListener("input", () => {
			persistBlockedRoutesState();
			const label = row.querySelector("[data-blocked-route-status]");
			if (label) label.textContent = "Unsaved; save to validate and install.";
			updateUnsavedChangesIndicator();
		});

		const removeButton = row.querySelector<HTMLButtonElement>("[data-blocked-route-remove]");
		removeButton?.addEventListener("click", () => {
			row.remove();
			popupState.formEditRevision++;
			persistBlockedRoutesState();
			updateUnsavedChangesIndicator();
		});
	}

	function addBlockedRouteRow(): void {
		const blockedRoutesList = getBlockedRoutesList();
		if (!blockedRoutesList) {
			return;
		}

		const wrapper = document.createElement("div");
		wrapper.innerHTML = renderBlockedRouteRow({ value: "", enabled: true }, blockedRoutesList.children.length);
		const row = wrapper.firstElementChild as HTMLDivElement | null;
		if (!row) {
			return;
		}

		blockedRoutesList.appendChild(row);
		bindBlockedRouteRow(row);
		row.querySelector<HTMLInputElement>("[data-blocked-route-value]")?.focus();
	}

  async function setRouteBlockingEnabled(toggle: HTMLInputElement): Promise<void> {
    const enabled = toggle.checked;
    toggle.disabled = true;
    try {
      const stored = await loadSettings();
      stored.blockedRoutesEnabled = enabled;
      await chrome.storage.sync.set({[AdCheckShared.STORAGE_KEY]: stored});
      if (popupState.currentSettings) popupState.currentSettings.blockedRoutesEnabled = enabled;
      popupState.savedSettings.blockedRoutesEnabled = enabled;
      popupState.savedSettingsSnapshot = serializeSettings(popupState.savedSettings);
      const syncResult = await refreshBlockingStatus();
      if (!syncResult || syncResult.installedCount === null) {
        showStatus("Route blocking setting saved, but installed rules could not be verified.");
      } else if (enabled) {
        showStatus(
          syncResult.syncError
            ? "Route blocking turned on, but Chrome could not update rules."
            : "Route blocking turned on.",
        );
      } else if (syncResult.syncError || syncResult.installedCount > 0) {
        const remaining = syncResult.installedCount;
        showStatus(
          `Route blocking turned off, but Chrome still has ${remaining} active ${remaining === 1 ? "rule" : "rules"}.`,
        );
      } else {
        showStatus("Route blocking turned off. Nothing is blocked.");
      }
    } catch (error: unknown) {
      toggle.checked = !enabled;
      showStatus(isExtensionContextInvalidatedError(error) ? "Extension reloaded. Reopen the popup." : "Could not change route blocking. Try again.");
    } finally {
      toggle.disabled = false;
      updateUnsavedChangesIndicator();
    }
  }

  async function refreshBlockingStatus(): Promise<{ installedCount: number | null; syncError: string } | null> {
    try {
      const response = await chrome.runtime.sendMessage({type: "SYNC_BLOCKED_ROUTE_RULES"}) as {installedCount?: number | null; syncError?: string; statuses?: {value: string; state: string; message: string}[]};
      const summary = document.getElementById("blockingStatus");
      const installed = typeof response.installedCount === "number" ? response.installedCount : null;
      const syncError = response.syncError ?? "";
      if (summary) {
        if (installed === null) {
          summary.textContent = syncError
            ? `Could not verify active rules in Chrome (${syncError}).`
            : "Could not verify active rules in Chrome.";
        } else {
          const baseText = `${installed} ${installed === 1 ? "rule" : "rules"} active in Chrome.`;
          summary.textContent = syncError ? `${baseText} Sync failed: ${syncError}` : baseText;
        }
      }
      const labels: Record<string, string> = {installed: "Active", saved: "Saved", disabled: "Off", invalid: "Invalid", "omitted-due-to-limit": "Skipped"};
      for (const row of Array.from(document.querySelectorAll<HTMLElement>("[data-blocked-route-row]"))) {
        const value = row.querySelector<HTMLInputElement>("[data-blocked-route-value]")?.value.trim();
        const status = response.statuses?.find(item => item.value === value);
        const label = row.querySelector<HTMLElement>("[data-blocked-route-status]");
        if (label && status) { label.textContent = `${labels[status.state] ?? status.state}: ${status.message}`; label.dataset.state = status.state; }
        else if (label && !value) label.textContent = "";
      }
      return { installedCount: installed, syncError };
    } catch {
      const summary = document.getElementById("blockingStatus");
      if (summary) summary.textContent = "Could not verify installed blocking rules.";
      return null;
    }
  }

	function persistBlockedRoutesState(): void {
		const settings = collectSettingsFromForm();
		popupState.currentSettings = settings;
	}

	function collectBlockedRoutesFromForm(): BlockedRouteEntry[] {
		const blockedRoutesList = getBlockedRoutesList();
		if (!blockedRoutesList) {
			return [];
		}

		const entries: BlockedRouteEntry[] = [];
		for (const row of Array.from(blockedRoutesList.querySelectorAll<HTMLElement>(".adcheck-blocked-route-row"))) {
			const value = row.querySelector<HTMLInputElement>("[data-blocked-route-value]")?.value.trim() ?? "";
			if (!value) {
				continue;
			}

			entries.push({
				value,
				enabled: row.querySelector<HTMLInputElement>("[data-blocked-route-enabled]")?.checked ?? true,
			});
		}

		return AdCheckShared.normalizeBlockedRoutes(entries, []);
	}

	function collectBlockedRoutesEnabled(): boolean {
		return getBlockedRoutesSection()?.querySelector<HTMLInputElement>("#blockedRoutesToggle")?.checked ?? true;
	}

	function getBlockedRoutesSection(): HTMLDivElement | null {
		return formRoot?.querySelector<HTMLDivElement>("#blockedRoutesSection") ?? null;
	}

	function getBlockedRoutesList(): HTMLDivElement | null {
		return getBlockedRoutesSection()?.querySelector<HTMLDivElement>("#blockedRoutesList") ?? null;
	}

	function bindWindowGlobalsActions(): void {
		if (!formRoot) {
			return;
		}

		// The accordion toggle is already wired by bindSectionActions (via
		// [data-accordion-toggle]), so we only need to bind the custom Add
		// and Remove buttons here.

		const addButton = formRoot.querySelector<HTMLButtonElement>("[data-wg-add]");
		if (addButton) {
			addButton.addEventListener("click", (event) => {
				event.stopPropagation();
				expandSection("windowGlobals");
				addWindowGlobalRow();
			});
		}

		for (const removeButton of Array.from(
			formRoot.querySelectorAll<HTMLButtonElement>("[data-wg-remove]"),
		)) {
			removeButton.addEventListener("click", () => {
				removeWindowGlobalRow(removeButton);
			});
		}
	}

	function addWindowGlobalRow(): void {
		if (!formRoot) {
			return;
		}

		const list = formRoot.querySelector<HTMLElement>('[data-entry-list="windowGlobals"]');
		if (!list) {
			return;
		}

		const bundleOptions = getCurrentBundleOptions();
		const wrapper = document.createElement("div");
		wrapper.className = "adcheck-wg-entry-row";
		wrapper.innerHTML = renderWindowGlobalRowContent({ path: "", awaitBundle: "" }, bundleOptions);

		list.appendChild(wrapper);
		wrapper.querySelector<HTMLInputElement>("[data-wg-path]")?.focus();
		wrapper.querySelector<HTMLButtonElement>("[data-wg-remove]")?.addEventListener("click", () => {
			removeWindowGlobalRow(wrapper.querySelector<HTMLButtonElement>("[data-wg-remove]"));
		});
	}

	function removeWindowGlobalRow(button: HTMLButtonElement | null): void {
		if (!button) {
			return;
		}

		const row = button.closest(".adcheck-wg-entry-row");
		const list = button.closest('[data-entry-list="windowGlobals"]');
		row?.remove();

		if (list && list.children.length === 0) {
			addWindowGlobalRow();
		}
		popupState.formEditRevision++;
		updateUnsavedChangesIndicator();
	}

	function collectWindowGlobalsFromForm(): AdCheckShared.WindowGlobalEntry[] {
		const rows = Array.from(
			document.querySelectorAll<HTMLElement>("[data-wg-row], .adcheck-wg-entry-row"),
		);
		const entries: AdCheckShared.WindowGlobalEntry[] = [];

		for (const row of rows) {
			const pathInput = row.querySelector<HTMLInputElement>("[data-wg-path]");
			const bundleSelect = row.querySelector<HTMLSelectElement>("[data-wg-bundle]");
			const path = pathInput?.value.trim() ?? "";
			if (!path) {
				continue;
			}

			const label = row.querySelector<HTMLInputElement>("[data-wg-label]")?.value.trim() ?? "";
			entries.push({
				path,
				awaitBundle: bundleSelect?.value.trim() ?? "",
				...(label && label !== path ? { label } : {}),
			});
		}

		return entries;
	}

	function renderWindowGlobalRowContent(entry: AdCheckShared.WindowGlobalEntry, bundleOptions: string[]): string {
		const hasMissingAwaitBundle =
			Boolean(entry.awaitBundle) && !bundleOptions.includes(entry.awaitBundle);
		return `
      <input
        class="adcheck-entry-input adcheck-wg-path"
        type="text"
        value="${escapeHtml(entry.path)}"
        title="${escapeHtml(entry.path)}"
        placeholder="e.g. window._pbjsGlobals"
        aria-label="Window global path"
        data-wg-path
      />
      <div class="adcheck-wg-select-wrapper">
        <select class="adcheck-wg-select" data-wg-bundle aria-label="When to read">
          <option value="">Immediately</option>
          ${hasMissingAwaitBundle ? `<option value="${escapeHtml(entry.awaitBundle)}" selected>After ${escapeHtml(entry.awaitBundle)} (missing)</option>` : ""}
          ${bundleOptions
						.map((bundle) => `<option value="${escapeHtml(bundle)}"${entry.awaitBundle === bundle ? " selected" : ""}>After ${escapeHtml(bundle)}</option>`)
						.join("")}
        </select>
        <span class="adcheck-wg-select-arrow" aria-hidden="true">›</span>
      </div>
      <button class="adcheck-row-remove" type="button" data-wg-remove aria-label="Remove window global">×</button>
      <input
        class="adcheck-entry-input adcheck-wg-label"
        type="text"
        value="${escapeHtml(entry.label ?? "")}"
        placeholder="Display name (optional), e.g. Section ID"
        aria-label="Display name shown in the widget"
        data-wg-label
      />
    `;
	}

	function getCurrentBundleOptions(): string[] {
		const inputs = Array.from(
			document.querySelectorAll<HTMLInputElement>('input[data-section-key="bundles"]'),
		);
		return inputs.map((input) => input.value.trim()).filter((value) => value.length > 0);
	}
})();
