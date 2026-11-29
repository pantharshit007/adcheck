import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

function evaluate(context, path, exports = '') {
  let source = readFileSync(path, 'utf8');
  if (exports) source = source.replace(/\}\)\(\);\s*$/, `globalThis.api = {${exports}}; })();`);
  vm.runInContext(ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None}}).outputText, context);
}
function fixture(kind = 'background') {
  const listeners = {};
  const event = name => ({addListener(fn) {listeners[name] = fn;}});
  let rules = [], dynamic = [], writes = 0, notifications = 0;
  const sentMessages = [];
  const timers = new Map(); let timerId = 0; const microtasks = [];
  const chrome = {
    runtime: {onInstalled: event('installed'), onMessage: event('message'), getManifest: () => ({version: '1.2.1'})},
    commands: {onCommand: event('command'), getAll: async () => [{name: 'toggle-widget', shortcut: '⌥⇧A'}]},
    storage: {onChanged: event('settings'), sync: {get: async () => ({}), set: async () => {}}, local: {get: async () => ({}), set: async () => {}, remove: async () => {}}, session: {get: async () => ({}), set: async () => {writes++;}, remove: async () => {}}},
    tabs: {onActivated: event('activated'), onUpdated: event('updated'), onRemoved: event('removed'), query: async () => [{id: 1, url: 'https://publisher.test/'}], sendMessage: async (tabId, message) => {notifications++; sentMessages.push({tabId, message});}},
    webRequest: {onBeforeRequest: event('before'), onCompleted: event('completed'), onErrorOccurred: event('error')},
    action: {setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, setIcon: async () => {}},
    declarativeNetRequest: {
      getSessionRules: async () => rules, getDynamicRules: async () => dynamic,
      updateDynamicRules: async () => {dynamic = [];},
      updateSessionRules: async options => {rules = options.addRules;},
      isRegexSupported: async ({regex}) => ({isSupported: !regex.includes('(?='), reason: 'syntaxError'})
    }
  };
  const warnings = [];
  const context = vm.createContext({chrome, console: {...console, warn: (...args) => warnings.push(args)}, URL, queueMicrotask(fn) {microtasks.push(fn);}, navigator: {userAgent: 'Chrome/140'}, self: {importScripts() {}}, setTimeout(fn) {timers.set(++timerId, fn); return timerId;}, clearTimeout(id) {timers.delete(id);}, window: {__ADCHECK_BOOTSTRAPPED__: true, location: {hostname: 'publisher.test', href: 'https://publisher.test/'}}, document: {cookie: '', getElementById: () => null, querySelector: selector => {if(selector === '[') throw Error('Invalid selector');return null;}, querySelectorAll: () => []}});
  evaluate(context, 'src/shared/defaults.ts');
  if (kind === 'background') evaluate(context, 'src/background.ts', 'settingsCache, getTabState, pendingRequests, syncBlockedRouteRules, ensureSettings, getInstalledBlockedCountForTab, getSyncError: () => blockingSyncError, unready: () => {trackingReady = false;}, ready: () => {trackingReady = true; for (const event of earlyEvents.splice(0)) event();}, getStatus: () => blockingStatus, earlyEventCount: () => earlyEvents.length');
  else if (kind === 'popup') evaluate(context, 'src/popup.ts', 'parseBackup');
  else evaluate(context, 'src/content.ts', 'state, copyPayloads, buildSnapshot, buildBundleResults, buildWindowGlobalResults, runChecks, applySettings, persistCollapsedState, loadCollapsedGroups, persistCollapsedGroups, persistCollapsedGroup, executeOverrideScriptsInOrder, teardownSiteOverride, tryApplySiteOverride, getActiveBlockedRouteCount, renderGroup, renderResult, renderWindowGlobalsGroup, renderDuplicateBundleBadge, copyToClipboard');
  if (kind === "background") context.api.ready();
  return {context, chrome, warnings, listeners, microtasks, api: context.api, shared: context.AdCheckShared, timers, rules: () => rules, writes: () => writes, notifications: () => notifications, sentMessages};
}
const request = (id, extra = {}) => ({tabId: 1, requestId: String(id), type: 'script', url: 'https://cdn.test/script.js?secret=123', timeStamp: 100, ...extra});

test('parallel requests retain every result and persist in bounded batches', async () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  for (let i = 0; i < 100; i++) f.listeners.before(request(i));
  for (let i = 0; i < 100; i++) f.listeners.completed(request(i, {timeStamp: 130, statusCode: 200}));
  const state = f.api.getTabState(1);
  assert.equal(state.history.length, 100); assert.equal(state.activeRequests.length, 0);
  assert.equal(state.history[0].loadTimeMs, 30); assert.equal(state.history[0].url, 'https://cdn.test/script.js');
  assert.equal(f.timers.size, 1); assert.equal(f.writes(), 0);
  for (const timer of f.timers.values()) timer(); await flush();
  assert.equal(f.writes(), 1); assert.equal(f.notifications(), 1);
});

test('reload generations discard late completions, redirects retain timing, tab closure clears pending', () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  f.listeners.before(request('old'));
  f.listeners.before(request('nav', {type: 'main_frame', url: 'https://publisher.test/'}));
  f.listeners.completed(request('old', {statusCode: 200}));
  assert.equal(f.api.getTabState(1).history.length, 0);
  f.listeners.before(request('new'));
  f.listeners.before(request('new', {url: 'https://cdn.test/redirected.js', timeStamp: 120}));
  f.listeners.completed(request('new', {url: 'https://cdn.test/redirected.js', timeStamp: 150, statusCode: 200}));
  assert.equal(f.api.getTabState(1).history[0].loadTimeMs, 50);
  f.listeners.before(request('pending')); f.listeners.removed(1);
  assert.equal(f.api.pendingRequests.size, 0); assert.equal(f.timers.size, 0);
  f.listeners.completed(request('pending')); assert.equal(f.api.getTabState(1).history.length, 0);
});

test('paused, non-script, and empty configurations retain no requests', () => {
  const f = fixture(); f.listeners.before(request(1)); assert.equal(f.api.pendingRequests.size, 0);
  f.api.settingsCache.current.enabled = true;
  f.listeners.before(request(2, {type: 'image'}));
  f.api.settingsCache.current.bundles = []; f.listeners.before(request(4));
  assert.equal(f.api.pendingRequests.size, 0); assert.equal(f.writes(), 0);
});

test('unmatched scripts are retained so renamed bundles match without a reload', async () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  f.listeners.before(request(1, {url: 'https://cdn.test/apinstreambundle.js?v=2'}));
  f.listeners.completed(request(1, {url: 'https://cdn.test/apinstreambundle.js?v=2', statusCode: 200}));
  const [entry] = f.api.getTabState(1).history;
  assert.deepEqual([...entry.matchedChecks], []);
  // Unmatched scripts are persisted but do not wake the widget.
  for (const timer of f.timers.values()) timer(); f.timers.clear(); await flush();
  assert.equal(f.notifications(), 0);
  // Renaming the bundle keeps the history.
  f.listeners.settings({'adcheck-settings': {newValue: {...f.api.settingsCache.current, bundles: ['apinstreambundle']}}}, 'sync');
  assert.equal(f.api.getTabState(1).history.length, 1);
  const c = fixture('content');
  c.api.state.settings.bundles = ['apinstreambundle'];
  c.api.state.networkState.history = [{...entry}];
  assert.equal(c.api.buildBundleResults()[0].status, 'pass');
});

test('history eviction keeps matched bundle entries', () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  f.listeners.before(request('bundle')); f.listeners.completed(request('bundle', {statusCode: 200}));
  for (let i = 0; i < f.shared.MAX_NETWORK_HISTORY + 5; i++) {
    const url = `https://cdn.test/other-${i}.js`;
    f.listeners.before(request(i, {url})); f.listeners.completed(request(i, {url, statusCode: 200}));
  }
  const history = f.api.getTabState(1).history;
  assert.equal(history.length, f.shared.MAX_NETWORK_HISTORY);
  assert.equal(history[0].requestId, 'bundle');
});

test('bundle matching modes and malformed cookies', () => {
  const {shared} = fixture();
  assert.equal(shared.matchesBundle('script.js', 'https://test/other?script.js', 'script'), false);
  assert.equal(shared.matchesBundle('script.js', 'https://test/script.js?v=1', 'xmlhttprequest'), false);
  assert.equal(shared.matchesBundle('apinstreambundle', 'https://cdn.test/js/apInstreamBundle.js', 'script'), true);
  assert.equal(shared.matchesBundle('prebid', 'https://cdn.test/prebid.min.js', 'script'), true);
  assert.equal(shared.matchesBundle('cdn.test/tag/gpt', 'https://cdn.test/tag/gpt.js', 'script'), true);
  assert.equal(shared.matchesBundle('filename:gpt.js', 'https://cdn.test/mygpt.js', 'script'), false);
  assert.equal(shared.matchesBundle('filename:gpt.js', 'https://cdn.test/GPT.js', 'script'), true);
  assert.equal(shared.matchesBundle('url:other', 'https://test/other', 'script'), true);
  assert.equal(shared.matchesBundle('url:v=1', 'https://test/a.js?v=1', 'script'), true);
  assert.equal(shared.matchesBundle('regex:script\\.js$', 'https://test/script.js', 'script'), true);
  assert.deepEqual(Array.from(shared.parseCookieString('empty=; eq=a=b; encoded=a%3Bb%3Dc; bad=%ZZ; good=yes'), pair => Array.from(pair)), [['empty',''], ['eq','a=b'], ['encoded','a;b=c'], ['bad','%ZZ'], ['good','yes']]);
});

test('HTTP errors and blocked requests fail immediately; successful scripts pass', () => {
  const f = fixture('content');
  const state = f.api.state;
  state.networkState.history = [{...request(1), resourceType: 'script', status: 'completed', statusCode: 404}];
  assert.equal(f.api.buildBundleResults()[0].status, 'fail');
  state.networkState.history[0].statusCode = 200;
  assert.equal(f.api.buildBundleResults()[0].status, 'pass');
  state.networkState.history[0].status = 'error'; state.networkState.history[0].error = 'net::ERR_BLOCKED_BY_CLIENT';
  assert.equal(f.api.buildBundleResults()[0].status, 'fail');
});

test('blocked routes apply on all sites except ignored domains', async () => {
  const f = fixture();
  f.chrome.tabs.query = async () => [{id: 1, url: 'https://www.publisher.test/'}, {id: 2, url: 'https://other.test/'}, {id: 3, url: 'https://ignored.test/'}];
  Object.assign(f.api.settingsCache.current, {enabled: true, ignoredDomains: ['ignored.test'], blockedRoutes: [{value: 'ads?pvsid', enabled: true}, {value: 'ads?en', enabled: false}]});
  await f.api.syncBlockedRouteRules();
  assert.equal(f.rules().length, 1);
  assert.equal(f.rules()[0].condition.tabIds, undefined);
  assert.deepEqual([...f.rules()[0].condition.excludedTabIds], [3]);
  assert.match(f.api.getStatus()[0].message, /all sites/);
  assert.equal(f.api.getStatus()[1].message, 'This rule is unchecked.');
});

test('URL ignore rules control tracking and blocking across same-site navigation', async () => {
  const f = fixture();
  const article = 'https://publisher.test/article';
  const feed = 'https://publisher.test/feed.XML?edition=1';
  let url = article;
  f.chrome.tabs.query = async () => [{id: 1, url}];
  Object.assign(f.api.settingsCache.current, {
    enabled: true,
    blockedRoutesEnabled: true,
    ignoredDomains: [String.raw`/\.xml(?:\?.*)?$/i`],
    blockedRoutes: [{value: 'ads.js', enabled: true}],
  });
  f.listeners.before(request('article', {type: 'main_frame', url: article}));
  f.listeners.before(request('article-script'));
  assert.equal(f.api.pendingRequests.size, 1);

  url = feed;
  f.listeners.updated(1, {url});
  await f.api.syncBlockedRouteRules();
  assert.deepEqual([...f.rules()[0].condition.excludedTabIds], [1]);
  f.listeners.before(request('feed-script'));
  assert.equal(f.api.pendingRequests.size, 0);

  url = article;
  f.listeners.updated(1, {url});
  await f.api.syncBlockedRouteRules();
  assert.equal(f.rules()[0].condition.excludedTabIds, undefined);
  f.listeners.before(request('article-script-again'));
  assert.equal(f.api.pendingRequests.size, 1);
});

test('DNR rejects unsupported regex and flags while retaining valid rules; ignore and pause apply', async () => {
  const f = fixture(); Object.assign(f.api.settingsCache.current, {enabled: true, blockedRoutes: [{value: 'ads.js', enabled: true}, {value: '/(?=bad)/', enabled: true}, {value: '/ads/g', enabled: true}]});
  await f.api.syncBlockedRouteRules();
  assert.equal(f.rules().length, 1); assert.equal(f.rules()[0].condition.tabIds, undefined);
  assert.equal(f.api.getStatus().filter(x => x.state === 'invalid').length, 2);
  f.api.settingsCache.current.ignoredDomains = ['publisher.test']; await f.api.syncBlockedRouteRules(); assert.deepEqual([...f.rules()[0].condition.excludedTabIds], [1]);
  f.api.settingsCache.current.ignoredDomains = []; f.api.settingsCache.current.enabled = false;
  await f.api.syncBlockedRouteRules(); assert.equal(f.rules().length, 0);
});

test('blocked routes use regex only when explicit and keep URL-filter syntax', async () => {
  const f = fixture(); Object.assign(f.api.settingsCache.current, {enabled: true, blockedRoutes: [
    {value: '/ads\\/|tracking/i', enabled: true}, {value: '||ads.example.com^', enabled: true}, {value: 'regex:track(ing)?', enabled: true}, {value: '/ads\\/|tracking', enabled: true}
  ]});
  await f.api.syncBlockedRouteRules();
  const [slash, filter, prefixed, notRegex] = f.rules().map(rule => rule.condition);
  assert.equal(slash.regexFilter, 'ads\\/|tracking'); assert.equal(slash.isUrlFilterCaseSensitive, false);
  assert.equal(filter.urlFilter, '||ads.example.com^'); assert.equal(filter.regexFilter, undefined);
  assert.equal(prefixed.regexFilter, 'track(ing)?');
  assert.equal(notRegex.urlFilter, '/ads\\/|tracking');
  assert.equal(f.api.getStatus().every(status => status.state === 'installed'), true);
});

test('failed settings initialization still drains a bounded early-event queue', async () => {
  const f = fixture(); f.api.unready(); f.api.settingsCache.current.enabled = true;
  for (let i = 0; i < 1500; i++) f.listeners.before(request(i));
  f.chrome.storage.sync.get = async () => { throw Error('sync unavailable'); };
  assert.equal(f.api.earlyEventCount(), 1000);
  f.microtasks[0](); await flush();
  assert.equal(f.api.earlyEventCount(), 0); assert.equal(f.api.pendingRequests.size, 1000);
  f.listeners.before(request('after')); assert.equal(f.api.pendingRequests.size, 1001);
});

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
test('single-flight checks coalesce notifications and manual refresh discards older results', async () => {
  const f = fixture('content');
  Object.assign(f.context.window, {setTimeout: () => 1, clearTimeout() {}, setInterval: () => 2, clearInterval() {}});
  Object.assign(f.api.state.settings, {enabled: true, bundles: [], windowGlobals: [{path:'player', awaitBundle:''}]});
  let release, reads = 0;
  f.chrome.runtime.sendMessage = async msg => {
    if (msg.type.includes('TAB_NETWORK_STATE')) return {state: f.shared.createEmptyTabState()};
    if (msg.type === 'GET_USER_SCRIPT_STATUS') return {status:{available:true}};
    if (msg.type === 'READ_WINDOW_GLOBALS') {
      reads++;
      if (reads === 1) return new Promise(resolve => { release = resolve; });
      return {results:[{path:'player', type:'number', value:'new'}]};
    }
  };
  const run = f.api.runChecks(false); await flush();
  for (let i = 0; i < 30; i++) void f.api.runChecks(false);
  void f.api.runChecks(true); await flush();
  assert.equal(reads, 1);
  assert.equal(f.api.state.snapshot.windowGlobals.length, 0);
  release({results:[{path:'player',type:'number',value:'old'}]}); await run;
  assert.equal(reads, 2); assert.equal(f.api.state.snapshot.windowGlobals[0].rawValue, 'new');
});

test('user-script capability failure is immediate even when waiting for a bundle', async () => {
  const f = fixture('content');
  f.api.state.settings.windowGlobals = [{path:'player',awaitBundle:'script.js'}];
  f.chrome.runtime.sendMessage = async () => ({status:{available:false,message:'Enable Allow User Scripts for window global inspection.'}});
  const results = await f.api.buildWindowGlobalResults(f.api.state.snapshot);
  assert.equal(results[0].status, 'fail'); assert.match(results[0].detail, /window global/);
});

test('override teardown cancels the remaining script sequence', async () => {
  const f = fixture('content'); let release, executions = 0;
  f.chrome.runtime.sendMessage = async msg => {
    if (msg.type === 'EXECUTE_SITE_OVERRIDE_SCRIPT') { executions++; return new Promise(resolve => {release=resolve;}); }
  };
  const run = f.api.executeOverrideScriptsInOrder([{kind:'inline',scriptCode:'first()'}, {kind:'inline',scriptCode:'second()'}], 0);
  await flush(); assert.equal(executions, 1);
  f.api.teardownSiteOverride(); release({ok:true}); await run;
  assert.equal(executions, 1);
});

test('DNR limits report omitted rules and later synchronization recovers after rejection', async () => {
  const f = fixture(); f.chrome.declarativeNetRequest.MAX_NUMBER_OF_SESSION_RULES = 1;
  Object.assign(f.api.settingsCache.current, {enabled:true,blockedRoutes:[{value:'first',enabled:true},{value:'second',enabled:true}]});
  await f.api.syncBlockedRouteRules(); assert.equal(f.rules().length, 1);
  assert.equal(f.api.getStatus()[1].state, 'omitted-due-to-limit');
  const update = f.chrome.declarativeNetRequest.updateSessionRules;
  f.chrome.declarativeNetRequest.updateSessionRules = async () => {throw Error('temporary failure');};
  await f.api.syncBlockedRouteRules(); assert.match(f.api.getStatus()[0].message, /Installation failed/);
  f.chrome.declarativeNetRequest.updateSessionRules = update;
  await f.api.syncBlockedRouteRules(); assert.equal(f.api.getStatus()[0].state,'installed');
});

test('worker startup restores session history before queued requests and storage failures do not stop tracking', async () => {
  const f = fixture(); f.api.unready();
  const settings = {...f.shared.cloneDefaultSettings(), enabled:true};
  f.chrome.storage.sync.get = async () => ({'adcheck-settings':settings});
  f.chrome.storage.session.get = async () => ({'adcheck-tab-state:1': {version:1,state:{history:[{requestId:'restored',url:'https://cdn.test/script.js',resourceType:'script',status:'completed',statusCode:200}],activeRequests:[],lastUpdatedAt:1}}});
  f.listeners.before(request('early'));
  f.listeners.completed(request('early',{statusCode:200}));
  await f.api.ensureSettings();
  assert.equal(f.api.getTabState(1).history.length, 2);
  const save = f.chrome.storage.session.set;
  f.chrome.storage.session.set = async () => {throw Error('storage unavailable');};
  for (const timer of f.timers.values()) timer(); f.timers.clear(); await flush();
  f.chrome.storage.session.set = save;
  f.listeners.before(request('later')); f.listeners.completed(request('later',{statusCode:200}));
  for (const timer of f.timers.values()) timer(); await flush();
  assert.equal(f.api.getTabState(1).history.length, 3); assert.equal(f.writes(), 1); assert.equal(f.warnings.length, 1);
});

test('pause cancels queued persistence and widget-only settings preserve history', async () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  f.listeners.before(request(1)); f.listeners.completed(request(1,{statusCode:200}));
  f.listeners.settings({'adcheck-settings':{newValue:{...f.api.settingsCache.current,widgetCollapsed:true}}},'sync');
  assert.equal(f.api.getTabState(1).history.length, 1);
  f.listeners.settings({'adcheck-settings':{newValue:{...f.api.settingsCache.current,enabled:false}}},'sync');
  for (const timer of f.timers.values()) timer(); await flush();
  assert.equal(f.writes(), 0); assert.equal(f.api.pendingRequests.size, 0);
});

test('display names for attributes, cookies and local storage keys are normalized and shown in the widget', () => {
  const {shared} = fixture();
  const settings = shared.mergeSettings({cookies: ['uid', 'sid'], attributes: ['data-instreamplayermode'], displayNames: {
    cookies: {uid: ' User ID ', sid: 'sid', removed: 'Gone'}, attributes: {'data-instreamplayermode': 'Player mode'}, bundles: {x: 'y'}
  }});
  assert.deepEqual(JSON.parse(JSON.stringify(settings.displayNames)), {attributes: {'data-instreamplayermode': 'Player mode'}, cookies: {uid: 'User ID'}});
  assert.equal(shared.getDisplayName(settings, 'cookies', 'sid'), 'sid');
  assert.deepEqual(JSON.parse(JSON.stringify(shared.mergeSettings({cookies: ['a']}).displayNames)), {});
  const c = fixture('content');
  Object.assign(c.api.state.settings, {cookies: ['uid'], displayNames: {cookies: {uid: 'User ID'}}});
  c.context.document.cookie = 'uid=42';
  const [cookie] = c.api.buildSnapshot().cookies;
  assert.equal(cookie.label, 'User ID'); assert.equal(cookie.sourceName, 'uid'); assert.equal(cookie.key, 'cookie:uid');
});

test('backups are plain settings objects', () => {
  const f = fixture('popup');
  const settings = f.api.parseBackup(JSON.stringify({enabled:true,bundles:['ad.js']}));
  assert.equal(settings.enabled,true); assert.deepEqual([...settings.bundles],['ad.js']);
  assert.equal(f.api.parseBackup('[]'),null); assert.equal(f.api.parseBackup('not json'),null);
});

test('settings normalization rejects malformed entries and does not mutate defaults', () => {
  const {shared} = fixture();
  const settings = shared.mergeSettings({bundles:[' ad.js ','ad.js',null,5],blockedRoutes:[null,{value:'ad.js',enabled:false}]});
  assert.deepEqual([...settings.bundles],['ad.js']); assert.equal(settings.blockedRoutes[0].enabled,false);
  assert.equal('blockingHostname' in shared.mergeSettings({blockingHostname:'publisher.test'}),false);
  const globals = shared.mergeSettings({windowGlobals:[{path:'window.a.b',awaitBundle:'',label:' Section '},{path:'window.c',awaitBundle:'',label:'window.c'},{path:'window.d',awaitBundle:''}]}).windowGlobals;
  assert.equal(globals[0].label,'Section'); assert.equal('label' in globals[1],false); assert.equal('label' in globals[2],false);
  settings.bundles.push('another.js'); assert.deepEqual([...shared.cloneDefaultSettings().bundles],['script.js']);
});

test('pausing during a slow check prevents the older result from restoring the snapshot', async () => {
  const f = fixture('content');
  Object.assign(f.context.window, {removeEventListener() {}, clearTimeout() {}, clearInterval() {}});
  Object.assign(f.api.state.settings, {enabled:true,bundles:[],windowGlobals:[{path:'player',awaitBundle:''}]});
  let release;
  f.chrome.runtime.sendMessage = async msg => {
    if (msg.type.includes('TAB_NETWORK_STATE')) return {state:f.shared.createEmptyTabState()};
    if (msg.type === 'GET_USER_SCRIPT_STATUS') return {status:{available:true}};
    if (msg.type === 'READ_WINDOW_GLOBALS') return new Promise(resolve => {release=resolve;});
    return {ok:true};
  };
  const run = f.api.runChecks(false); await flush();
  await f.api.applySettings({...f.api.state.settings,enabled:false});
  release({results:[{path:'player',type:'number',value:'obsolete'}]}); await run;
  assert.equal(f.api.state.snapshot.windowGlobals.length,0);
});

test('tab closure queues removal after an in-flight storage write', async () => {
  const f = fixture(); f.api.settingsCache.current.enabled = true;
  let release; const stored = {};
  f.chrome.storage.session.set = async value => {await new Promise(resolve => {release=resolve;}); Object.assign(stored,value);};
  f.chrome.storage.session.remove = async key => {delete stored[key];};
  f.listeners.before(request(1)); f.listeners.completed(request(1,{statusCode:200}));
  for (const timer of f.timers.values()) timer(); await flush();
  f.listeners.removed(1); release(); await flush();
  assert.deepEqual(stored,{}); assert.equal(f.api.pendingRequests.size,0);
});

test('duplicate bundle loads reconcile timing + history, distinguish distinct URLs, and handle 404/opaque timing', () => {
  const f = fixture('content');
  f.api.state.settings.bundles = ['script.js'];
  f.api.state.networkState.history = [
    {...request(1), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 12},
    {...request(2), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 18}
  ];
  const [dupPass] = f.api.buildBundleResults();
  assert.equal(dupPass.loadCount, 2);
  assert.equal(dupPass.requestCount, 2);
  assert.match(f.api.renderResult(dupPass), /Loaded 2×/);

  f.api.state.networkState.history = [
    {...request(1), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 12},
    {...request(2), resourceType: 'script', status: 'completed', statusCode: 500, loadTimeMs: 25}
  ];
  const [dupMixed] = f.api.buildBundleResults();
  assert.equal(dupMixed.loadCount, 1);
  assert.equal(dupMixed.requestCount, 2);
  assert.match(f.api.renderResult(dupMixed), /Requested 2×/);

  // Two distinct URLs matching a loose pattern should not accuse duplicate installation
  f.api.state.settings.bundles = ['prebid'];
  f.api.state.networkState.history = [
    {...request(1, {url: 'https://cdn.test/prebid-core.js'}), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 10},
    {...request(2, {url: 'https://cdn.test/prebid-adapter.js'}), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 15}
  ];
  const [distinctUrls] = f.api.buildBundleResults();
  assert.equal(distinctUrls.loadCount, 1);
  assert.equal(distinctUrls.duplicateUrlCount, 2);
  const distinctHtml = f.api.renderResult(distinctUrls);
  assert.match(distinctHtml, /2 URLs matched/);
  assert.doesNotMatch(distinctHtml, /Loaded 2×/);
  assert.match(distinctHtml, /Show 2 matched URLs/);

  // Timing spanning before tracking + tracked request reconciles without double-counting
  f.api.state.settings.bundles = ['script.js'];
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js?v=1', responseStatus: 200, duration: 11},
      {initiatorType: 'script', name: 'https://cdn.test/script.js?v=2', responseStatus: 200, duration: 14}
    ]
  };
  f.api.state.networkState.history = [
    {...request(3, {url: 'https://cdn.test/script.js'}), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 14}
  ];
  const [reconciled] = f.api.buildBundleResults();
  assert.equal(reconciled.loadCount, 2);
  assert.equal(reconciled.requestCount, 2);

  // Resource Timing with 404 followed by 200 + 200 should pass (not fail with Loaded 2×)
  f.api.state.networkState.history = [];
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 404, duration: 5},
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 200, duration: 12},
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 200, duration: 15}
    ]
  };
  const [perfMixed] = f.api.buildBundleResults();
  assert.equal(perfMixed.status, 'pass');
  assert.equal(perfMixed.loadCount, 2);
  assert.equal(perfMixed.requestCount, 3);

  // Opaque Resource Timing (responseStatus === 0) counts toward requestCount, not confirmed Loaded N×
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 0, duration: 10},
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 0, duration: 12}
    ]
  };
  const [perfOpaque] = f.api.buildBundleResults();
  assert.equal(perfOpaque.status, 'pass');
  assert.equal(perfOpaque.loadCount, 0);
  assert.equal(perfOpaque.requestCount, 2);
  assert.match(f.api.renderResult(perfOpaque), /Requested 2×/);

  // History 404 paired with timing [404, 200] keeps the 200 as extra
  f.api.state.networkState.history = [
    {...request(1, {url: 'https://cdn.test/script.js'}), resourceType: 'script', status: 'completed', statusCode: 404, loadTimeMs: 5}
  ];
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 404, duration: 5},
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 200, duration: 12}
    ]
  };
  const [paired404] = f.api.buildBundleResults();
  assert.equal(paired404.status, 'pass');
  assert.equal(paired404.loadCount, 1);
  assert.equal(paired404.requestCount, 2);

  // Earlier timing 200 is not dropped by a later in-flight request for the same URL
  f.api.state.networkState.history = [];
  f.api.state.networkState.activeRequests = [
    {requestId: 'inflight', resourceType: 'script', url: 'https://cdn.test/script.js', startedAt: 200}
  ];
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 200, duration: 10}
    ]
  };
  const [timingWithActive] = f.api.buildBundleResults();
  assert.equal(timingWithActive.status, 'pass');
  assert.equal(timingWithActive.loadCount, 1);
  assert.equal(timingWithActive.requestCount, 2);

  // [opaque, 200] with one tracked 200 matches 200<->200 first so confirmed loadCount stays 1
  f.api.state.networkState.activeRequests = [];
  f.api.state.networkState.history = [
    {...request(10, {url: 'https://cdn.test/script.js'}), resourceType: 'script', status: 'completed', statusCode: 200, loadTimeMs: 12}
  ];
  f.context.performance = {
    getEntriesByType: () => [
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 0, duration: 9},
      {initiatorType: 'script', name: 'https://cdn.test/script.js', responseStatus: 200, duration: 12}
    ]
  };
  const [opaqueBefore200] = f.api.buildBundleResults();
  assert.equal(opaqueBefore200.status, 'pass');
  assert.equal(opaqueBefore200.loadCount, 1);
  assert.equal(opaqueBefore200.requestCount, 2);
});

test('installed blocked routes count excludes rejected regex rules, ignores tabs, and retains count on update/removal failure', async () => {
  const b = fixture('background');
  Object.assign(b.api.settingsCache.current, {
    enabled: true,
    blockedRoutesEnabled: true,
    blockedRoutes: [{value: '/ads/g', enabled: true}, {value: 'ads.js', enabled: true}]
  });
  await b.api.syncBlockedRouteRules();
  assert.equal(b.api.getInstalledBlockedCountForTab(1), 1);

  // If a subsequent updateSessionRules call rejects while disabling blocking (even with all routes deleted),
  // Chrome retains the existing 1 rule and reports syncError
  const origUpdate = b.chrome.declarativeNetRequest.updateSessionRules;
  b.chrome.declarativeNetRequest.updateSessionRules = async () => { throw Error('DNR busy'); };
  b.api.settingsCache.current.blockedRoutesEnabled = false;
  b.api.settingsCache.current.blockedRoutes = [];
  await b.api.syncBlockedRouteRules();
  assert.equal(b.api.getInstalledBlockedCountForTab(1), 1);
  assert.match(b.api.getSyncError(), /DNR busy/);
  b.chrome.declarativeNetRequest.updateSessionRules = origUpdate;
  b.api.settingsCache.current.blockedRoutesEnabled = true;

  // If legacy dynamic-rule cleanup fails after worker restart, existing session rules still count
  const origGetDynamic = b.chrome.declarativeNetRequest.getDynamicRules;
  b.chrome.declarativeNetRequest.getDynamicRules = async () => { throw Error('dynamic rules unavailable'); };
  await b.api.syncBlockedRouteRules();
  assert.equal(b.api.getInstalledBlockedCountForTab(1), 1);
  b.chrome.declarativeNetRequest.getDynamicRules = origGetDynamic;

  b.api.settingsCache.current.blockedRoutes = [{value: '/ads/g', enabled: true}];
  await b.api.syncBlockedRouteRules();
  assert.equal(b.api.getInstalledBlockedCountForTab(1), 0);

  b.api.settingsCache.current.blockedRoutes = [{value: 'ads.js', enabled: true}];
  b.api.settingsCache.current.ignoredDomains = ['publisher.test'];
  await b.api.syncBlockedRouteRules();
  assert.equal(b.api.getInstalledBlockedCountForTab(1), 0);

  const c = fixture('content');
  c.api.state.settings.enabled = true;
  c.api.state.settings.blockedRoutesEnabled = true;
  c.api.state.installedBlockedRoutesCount = 2;
  assert.equal(c.api.getActiveBlockedRouteCount(), 2);
  // Even if blockedRoutesEnabled is false, retained Chrome rules still surface until removed
  c.api.state.settings.blockedRoutesEnabled = false;
  assert.equal(c.api.getActiveBlockedRouteCount(), 2);
  c.api.state.installedBlockedRoutesCount = 0;
  assert.equal(c.api.getActiveBlockedRouteCount(), 0);
});

test('overlapping failed widget toggles roll back to the last persisted collapsed state', async () => {
  const f = fixture('content');
  f.api.state.settings.widgetCollapsed = false;
  const rejectors = [];
  f.chrome.storage.sync.set = () => new Promise((_, reject) => { rejectors.push(reject); });

  const first = f.api.persistCollapsedState(true);
  const second = f.api.persistCollapsedState(false);
  const third = f.api.persistCollapsedState(true);
  // Optimistic value differs from persisted false before rejection
  assert.equal(f.api.state.settings.widgetCollapsed, true);

  rejectors[0](Error('sync quota'));
  rejectors[1](Error('sync quota'));
  rejectors[2](Error('sync quota'));
  await Promise.all([first, second, third]);
  assert.equal(f.api.state.settings.widgetCollapsed, false);
});

test('collapsed widget groups normalize, persist to local storage, and roll back on failure', async () => {
  const f = fixture('content');
  assert.deepEqual(
    JSON.parse(JSON.stringify(f.shared.normalizeCollapsedGroups(['cookies', 'cookies', 'invalid', 42, 'bundles']))),
    ['cookies', 'bundles']
  );

  let saved = null;
  f.chrome.storage.local.set = async values => { saved = values[f.shared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY]; };
  f.chrome.storage.local.get = async () => ({[f.shared.WIDGET_COLLAPSED_GROUPS_STORAGE_KEY]: saved});

  await f.api.persistCollapsedGroups(['cookies', 'bundles']);
  assert.deepEqual([...saved], ['cookies', 'bundles']);
  assert.deepEqual([...(await f.api.loadCollapsedGroups())], ['cookies', 'bundles']);

  // Independent per-group collapse in another tab merges instead of overwriting
  saved = ['cookies'];
  f.api.state.collapsedGroups = new Set();
  await f.api.persistCollapsedGroup('bundles', true);
  assert.deepEqual([...saved].sort(), ['bundles', 'cookies']);

  // Consecutive failed writes roll back to the last persisted set
  const rejectors = [];
  f.chrome.storage.local.set = () => new Promise((_, reject) => { rejectors.push(reject); });
  const p1 = f.api.persistCollapsedGroups(['cookies']);
  const p2 = f.api.persistCollapsedGroups([]);
  rejectors[0](Error('storage error'));
  rejectors[1](Error('storage error'));
  await Promise.all([p1, p2]);
  assert.deepEqual([...f.api.state.collapsedGroups].sort(), ['bundles', 'cookies']);
});

test('expandable values preserve open state, exact copy payloads, failed-only filter, and collapsible groups', () => {
  const f = fixture('content');
  const longCookie = 'line1\r\n' + 'x'.repeat(80);
  const longUrl = 'https://cdn.example.com/very/long/path/to/ad-delivery-bundle/version/2026/script.js';
  const cookiePass = {
    key: 'cookie:uid', label: 'User ID', sourceName: 'uid', status: 'pass',
    explanation: 'cookie', detail: `Cookie available: "${longCookie.slice(0, 53)}…".`,
    storageKind: 'cookie', valuePreview: longCookie
  };
  const cookieFail = {
    key: 'cookie:missing', label: 'missing', sourceName: 'missing', status: 'fail',
    explanation: 'cookie', detail: 'Cookie not found.', failureMessage: 'Cookie not found.',
    storageKind: 'cookie'
  };
  const bundlePass = {
    key: 'bundle:script.js', label: 'script.js', status: 'pass',
    explanation: 'bundle', detail: 'Loaded', matchedUrl: longUrl, matchedUrls: [longUrl], loadTimeMs: 10, loadCount: 1, requestCount: 1
  };

  f.api.state.openDisclosures.add('disclosure:cookie:uid');
  const cookieHtml = f.api.renderResult(cookiePass);
  assert.match(cookieHtml, /Show full value/);
  assert.match(cookieHtml, /data-disclosure-key="disclosure:cookie:uid" open/);
  assert.match(cookieHtml, /data-copy-id="storage-val:cookie:uid"/);
  // Payload stored in JS Map preserves embedded \r\n without HTML attribute normalization
  assert.equal(f.api.copyPayloads.get('storage-val:cookie:uid'), longCookie);
  assert.equal(f.api.copyPayloads.get('source-name:cookie:uid'), 'uid');

  const bundleHtml = f.api.renderResult(bundlePass);
  assert.match(bundleHtml, /Show full URL/);
  assert.match(bundleHtml, /Copy URL/);
  assert.equal(f.api.copyPayloads.get('bundle-url:bundle:script.js'), longUrl);

  // Filter to failed only
  f.api.state.filterMode = 'failed';
  const filteredGroup = f.api.renderGroup('cookies', 'Cookies', 'desc', [cookiePass, cookieFail]);
  assert.doesNotMatch(filteredGroup, /User ID/);
  assert.match(filteredGroup, /missing/);
  assert.match(filteredGroup, /1 failed/);

  // Collapsed group
  f.api.state.filterMode = 'all';
  f.api.state.collapsedGroups.add('cookies');
  const collapsedGroup = f.api.renderGroup('cookies', 'Cookies', 'desc', [cookiePass, cookieFail]);
  assert.match(collapsedGroup, /adcheck-group is-collapsed/);
  assert.match(collapsedGroup, /aria-expanded="false"/);
});

test('toggle-widget keyboard command notifies active non-ignored tab only when enabled', async () => {
  const f = fixture('background');
  const settings = {...f.shared.cloneDefaultSettings(), enabled: true};
  f.chrome.storage.sync.get = async () => ({'adcheck-settings': settings});

  // Enabled on normal tab -> sends TOGGLE_WIDGET
  f.listeners.command('toggle-widget');
  await flush();
  assert.equal(f.sentMessages.length, 1);
  assert.equal(f.sentMessages[0].tabId, 1);
  assert.equal(f.sentMessages[0].message.type, 'TOGGLE_WIDGET');

  // Ignored tab -> does not send
  f.api.settingsCache.current.ignoredDomains = ['publisher.test'];
  f.chrome.storage.sync.get = async () => ({'adcheck-settings': {...settings, ignoredDomains: ['publisher.test']}});
  f.listeners.command('toggle-widget');
  await flush();
  assert.equal(f.sentMessages.length, 1);

  // Disabled -> does not send
  f.chrome.storage.sync.get = async () => ({'adcheck-settings': {...settings, enabled: false}});
  f.listeners.command('toggle-widget');
  await flush();
  assert.equal(f.sentMessages.length, 1);

  // GET_WIDGET_SHORTCUT returns the active Chrome command shortcut (or empty string if unset)
  const shortcutResponse = await new Promise(resolve => {
    f.listeners.message({type: 'GET_WIDGET_SHORTCUT'}, {}, resolve);
  });
  assert.deepEqual(JSON.parse(JSON.stringify(shortcutResponse)), {ok: true, shortcut: '⌥⇧A'});

  f.chrome.commands.getAll = async () => [{name: 'toggle-widget', shortcut: ''}];
  const unsetResponse = await new Promise(resolve => {
    f.listeners.message({type: 'GET_WIDGET_SHORTCUT'}, {}, resolve);
  });
  assert.deepEqual(JSON.parse(JSON.stringify(unsetResponse)), {ok: true, shortcut: ''});
});
