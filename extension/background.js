import { validateHistory, historicalBaseline, calculateDiscount } from "./history.js";

const histories = new Map();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.tab?.id == null || typeof sender.url !== "string") return;
  const url = new URL(sender.url);
  const tabId = sender.tab.id;

  if (message.type === "TRUEDEAL_HISTORY" && url.origin === "https://keepa.com" &&
      (url.pathname === "/keepaBox.html" || url.pathname.startsWith("/product/"))) {
    const history = validateHistory(message.history);
    if (!history) return;
    histories.set(tabId, history);
    chrome.tabs.sendMessage(tabId, { type: "TRUEDEAL_HISTORY_AVAILABLE", asin: history.asin }, { frameId: 0 }).catch(() => {});
    return;
  }

  if (message.type === "TRUEDEAL_GET_DISCOUNT" && sender.frameId === 0 && url.origin === "https://www.amazon.com") {
    const history = histories.get(tabId);
    chrome.storage.local.get({ period: 90, method: "median" }).then(settings => {
      const result = history?.asin === message.asin
        ? calculateDiscount(message.currentCents, historicalBaseline(history, Date.now(), settings)) : null;
      respond(result);
    }).catch(() => respond(null));
    if (!history || history.asin !== message.asin || !validateHistory(history)) {
      chrome.tabs.sendMessage(tabId, { type: "TRUEDEAL_REQUEST_HISTORY" }).catch(() => {});
    }
    return true;
  }
});

chrome.tabs.onRemoved.addListener(tabId => histories.delete(tabId));
