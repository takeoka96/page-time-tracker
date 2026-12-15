import {
  STORAGE_KEYS,
  addDuration,
  emptyActivity,
  normalizeUrl,
  pruneDailyActivity
} from "./lib/activity.js";

const ALARM_NAME = "page-time-tracker-tick";
const IDLE_SECONDS = 60;
let writeQueue = Promise.resolve();
let trackingSession = null;
let idle = false;
let focusedWindowId = null;

chrome.runtime.onInstalled.addListener(async () => {
  await ensureStorage();
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
});

chrome.runtime.onStartup.addListener(async () => {
  await initialize();
});

chrome.runtime.onSuspend.addListener(() => {
  void commitCurrentSession(Date.now());
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void refreshTracking();
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  void handleActiveTabChange(activeInfo.windowId, activeInfo.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && changeInfo.url) {
    void handleActiveTabChange(tab.windowId, tabId);
  } else if (
    tab.active &&
    changeInfo.title &&
    trackingSession?.tabId === tabId
  ) {
    trackingSession.title = changeInfo.title;
    void saveSession();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (trackingSession?.tabId === tabId) {
    void stopTracking();
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  focusedWindowId = windowId;
  void refreshTracking();
});

chrome.idle.onStateChanged.addListener((state) => {
  idle = state !== "active";
  void refreshTracking();
});

initialize().catch((error) => console.error("Failed to initialize tracker:", error));

async function initialize() {
  await ensureStorage();
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  const stored = await chrome.storage.session.get(STORAGE_KEYS.session);
  trackingSession = stored[STORAGE_KEYS.session] ?? null;

  const idleState = await chrome.idle.queryState(IDLE_SECONDS);
  idle = idleState !== "active";
  const window = await chrome.windows.getLastFocused({ populate: true });
  focusedWindowId = window.focused ? window.id : null;
  await refreshTracking();
}

async function ensureStorage() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.activity);
  if (!stored[STORAGE_KEYS.activity]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.activity]: emptyActivity() });
  }
}

async function refreshTracking() {
  if (idle || focusedWindowId === chrome.windows.WINDOW_ID_NONE) {
    await stopTracking();
    return;
  }

  const window = await chrome.windows.getLastFocused({ populate: true });
  if (!window.focused) {
    await stopTracking();
    return;
  }

  const tab = window.tabs?.find((candidate) => candidate.active);
  await setTrackingTab(window.id, tab);
}

async function handleActiveTabChange(windowId, tabId) {
  if (idle || windowId !== focusedWindowId) return;

  const tab = await chrome.tabs.get(tabId);
  await setTrackingTab(windowId, tab);
}

async function setTrackingTab(windowId, tab) {
  const url = normalizeUrl(tab?.url);
  if (!tab || !url) {
    await stopTracking();
    return;
  }

  const next = {
    tabId: tab.id,
    windowId,
    url,
    title: tab.title || url,
    host: new URL(url).host,
    startedAt: Date.now()
  };

  const unchanged =
    trackingSession?.tabId === next.tabId &&
    trackingSession?.windowId === next.windowId &&
    trackingSession?.url === next.url;

  if (unchanged) {
    trackingSession.title = next.title;
    await saveSession();
    return;
  }

  await commitCurrentSession(next.startedAt);
  trackingSession = next;
  await saveSession();
}

async function stopTracking() {
  await commitCurrentSession(Date.now());
  trackingSession = null;
  await saveSession();
}

async function commitCurrentSession(endMs) {
  if (!trackingSession || endMs <= trackingSession.startedAt) return;

  const session = trackingSession;
  trackingSession = { ...session, startedAt: endMs };

  writeQueue = writeQueue.then(async () => {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.activity);
    const current = stored[STORAGE_KEYS.activity] ?? emptyActivity();
    const updated = pruneDailyActivity(
      addDuration(
        current,
        { url: session.url, title: session.title, host: session.host },
        session.startedAt,
        endMs
      )
    );
    await chrome.storage.local.set({ [STORAGE_KEYS.activity]: updated });
  });

  await writeQueue;
}

async function saveSession() {
  await chrome.storage.session.set({
    [STORAGE_KEYS.session]: trackingSession
  });
}
