(() => {
  document.addEventListener("truedeal:keepa-history", event => {
    if (typeof event.detail !== "string" || event.detail.length > 2_000_000) return;
    let history;
    try { history = JSON.parse(event.detail); } catch { return; }
    chrome.runtime.sendMessage({ type: "TRUEDEAL_HISTORY", history }).catch(() => {});
  });
  chrome.runtime.onMessage.addListener(message => {
    if (message.type === "TRUEDEAL_REQUEST_HISTORY") document.dispatchEvent(new Event("truedeal:request-history"));
  });
  document.dispatchEvent(new Event("truedeal:request-history"));
})();
