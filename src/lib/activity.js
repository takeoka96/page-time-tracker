export const STORAGE_KEYS = {
  activity: "activity",
  session: "trackingSession"
};

export const ACTIVITY_SCHEMA_VERSION = 1;
export const DAILY_RETENTION_DAYS = 90;

export function normalizeUrl(rawUrl) {
  if (!rawUrl) return null;

  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function localDayKey(timestamp = Date.now()) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function emptyActivity() {
  return {
    schemaVersion: ACTIVITY_SCHEMA_VERSION,
    pages: {}
  };
}

export function addDuration(activity, page, startMs, endMs) {
  if (!page?.url || endMs <= startMs) return activity;

  const next = {
    schemaVersion: ACTIVITY_SCHEMA_VERSION,
    pages: { ...activity.pages }
  };
  const existing = activity.pages[page.url] ?? {
    url: page.url,
    title: page.title || page.url,
    host: page.host,
    totalMs: 0,
    sessions: 0,
    lastVisited: startMs,
    daily: {}
  };
  const updated = {
    ...existing,
    title: page.title || existing.title || page.url,
    host: page.host || existing.host,
    totalMs: existing.totalMs + (endMs - startMs),
    sessions: existing.sessions + 1,
    lastVisited: endMs,
    daily: { ...existing.daily }
  };

  let cursor = startMs;
  while (cursor < endMs) {
    const day = localDayKey(cursor);
    const nextDay = new Date(cursor);
    nextDay.setHours(24, 0, 0, 0);
    const segmentEnd = Math.min(endMs, nextDay.getTime());
    updated.daily[day] = (updated.daily[day] ?? 0) + segmentEnd - cursor;
    cursor = segmentEnd;
  }

  next.pages[page.url] = updated;
  return next;
}

export function pruneDailyActivity(activity, today = Date.now()) {
  const cutoff = new Date(today);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - DAILY_RETENTION_DAYS + 1);
  const cutoffKey = localDayKey(cutoff.getTime());

  const pages = {};
  for (const [url, page] of Object.entries(activity.pages)) {
    const daily = Object.fromEntries(
      Object.entries(page.daily ?? {}).filter(([day]) => day >= cutoffKey)
    );
    pages[url] = { ...page, daily };
  }

  return { schemaVersion: ACTIVITY_SCHEMA_VERSION, pages };
}

export function summarizePages(activity, range, now = Date.now()) {
  const start = rangeStart(range, now);
  const pages = Object.values(activity.pages)
    .map((page) => {
      const durationMs =
        range === "all"
          ? page.totalMs
          : Object.entries(page.daily ?? {}).reduce(
              (total, [day, duration]) =>
                day >= localDayKey(start) ? total + duration : total,
              0
            );

      return { ...page, durationMs };
    })
    .filter((page) => page.durationMs > 0)
    .sort((a, b) => b.durationMs - a.durationMs);

  return {
    pages,
    totalMs: pages.reduce((total, page) => total + page.durationMs, 0)
  };
}

function rangeStart(range, now) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);

  if (range === "week") {
    const day = date.getDay();
    date.setDate(date.getDate() - ((day + 6) % 7));
  } else if (range !== "today" && range !== "all") {
    throw new Error(`Unknown activity range: ${range}`);
  }

  return date.getTime();
}

export function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
