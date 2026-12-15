import {
  STORAGE_KEYS,
  emptyActivity,
  formatDuration,
  summarizePages
} from "../lib/activity.js";

const totalTime = document.querySelector("#total-time");
const pageCount = document.querySelector("#page-count");
const pageList = document.querySelector("#page-list");
const emptyState = document.querySelector("#empty-state");
const rangeButtons = [...document.querySelectorAll("[data-range]")];
let selectedRange = "today";
let currentActivity = emptyActivity();

rangeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedRange = button.dataset.range;
    rangeButtons.forEach((candidate) =>
      candidate.classList.toggle("active", candidate === button)
    );
    render();
  });
});

document.querySelector("#export-button").addEventListener("click", exportCsv);
document.querySelector("#reset-button").addEventListener("click", resetData);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[STORAGE_KEYS.activity]) {
    currentActivity = changes[STORAGE_KEYS.activity].newValue ?? emptyActivity();
    render();
  }
});

load().catch((error) => {
  console.error("Failed to load activity:", error);
  showError();
});

async function load() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.activity);
  currentActivity = stored[STORAGE_KEYS.activity] ?? emptyActivity();
  render();
}

function render() {
  const summary = summarizePages(currentActivity, selectedRange);
  totalTime.textContent = formatDuration(summary.totalMs);
  pageCount.textContent = `${summary.pages.length}ページ`;
  pageList.replaceChildren();
  emptyState.hidden = summary.pages.length > 0;

  summary.pages.slice(0, 20).forEach((page) => {
    const item = document.createElement("article");
    item.className = "page-item";

    const copy = document.createElement("div");
    const title = document.createElement("strong");
    const host = document.createElement("span");
    const duration = document.createElement("span");

    title.textContent = page.title || page.url;
    title.title = page.title || page.url;
    host.textContent = page.host || page.url;
    host.title = page.url;
    duration.className = "page-duration";
    duration.textContent = formatDuration(page.durationMs);

    copy.append(title, host);
    item.append(copy, duration);
    pageList.append(item);
  });
}

async function resetData() {
  const confirmed = window.confirm("すべての閲覧記録を削除しますか？");
  if (!confirmed) return;

  await chrome.storage.local.set({ [STORAGE_KEYS.activity]: emptyActivity() });
}

function exportCsv() {
  const rows = [
    ["Page", "URL", "Host", "Total milliseconds", "Last visited"],
    ...Object.values(currentActivity.pages).map((page) => [
      page.title,
      page.url,
      page.host,
      page.totalMs,
      new Date(page.lastVisited).toISOString()
    ])
  ];
  const csv = rows
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `page-time-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

function showError() {
  totalTime.textContent = "読み込み失敗";
  emptyState.textContent = "記録を読み込めませんでした";
  emptyState.hidden = false;
}
