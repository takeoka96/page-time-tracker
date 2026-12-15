import assert from "node:assert/strict";
import test from "node:test";
import {
  addDuration,
  emptyActivity,
  formatDuration,
  normalizeUrl,
  summarizePages
} from "./activity.js";

test("normalizes web URLs and removes fragments", () => {
  assert.equal(
    normalizeUrl("https://example.com/path?q=1#section"),
    "https://example.com/path?q=1"
  );
  assert.equal(normalizeUrl("chrome://extensions"), null);
});

test("adds duration and splits it across local days", () => {
  const start = new Date(2026, 0, 1, 23, 59, 0).getTime();
  const end = new Date(2026, 0, 2, 0, 1, 0).getTime();
  const activity = addDuration(
    emptyActivity(),
    { url: "https://example.com/", title: "Example", host: "example.com" },
    start,
    end
  );
  const page = activity.pages["https://example.com/"];

  assert.equal(page.totalMs, 120_000);
  assert.equal(page.sessions, 1);
  assert.equal(page.daily["2026-01-01"], 60_000);
  assert.equal(page.daily["2026-01-02"], 60_000);
});

test("summarizes pages for the selected range", () => {
  const now = new Date(2026, 0, 8, 12).getTime();
  let activity = emptyActivity();
  activity = addDuration(
    activity,
    { url: "https://example.com/", title: "Example", host: "example.com" },
    new Date(2026, 0, 8, 10).getTime(),
    new Date(2026, 0, 8, 10, 5).getTime()
  );
  activity = addDuration(
    activity,
    { url: "https://example.com/", title: "Example", host: "example.com" },
    new Date(2026, 0, 1, 10).getTime(),
    new Date(2026, 0, 1, 10, 10).getTime()
  );

  assert.equal(summarizePages(activity, "today", now).totalMs, 300_000);
  assert.equal(summarizePages(activity, "all", now).totalMs, 900_000);
});

test("formats durations compactly", () => {
  assert.equal(formatDuration(59_999), "59s");
  assert.equal(formatDuration(65_000), "1m 5s");
  assert.equal(formatDuration(3_661_000), "1h 1m");
});
