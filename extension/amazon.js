(() => {
  let host;
  let tooltipHost;
  let tooltipEvents;
  let revision = 0;
  let scheduled = false;
  let lastKey = "";
  let lastAnchor;
  let refreshTimer;
  let renderedKey = "";
  let availabilityAsin = "";
  let availabilitySince = 0;
  let availabilityTimer;
  let availability = "unknown";

  function readOffer() {
    const asin = document.querySelector('input#ASIN')?.value;
    if (!/^[A-Z0-9]{10}$/.test(asin)) return null;
    const region = [...document.querySelectorAll("#corePriceDisplay_desktop_feature_div, #corePrice_feature_div")].find(node => node.querySelector(".savingsPercentage"));
    if (!region) return null;
    const delivery = document.querySelector("#mir-layout-DELIVERY_BLOCK, #deliveryBlockMessage")?.textContent || "";
    const eligible = /FREE delivery/i.test(delivery) && !/orders over|orders of|over \$|Prime members|subscribe/i.test(delivery) &&
      !/prime exclusive|with prime|subscribe|trade.in|per month/i.test(region.textContent);
    const anchors = [...region.querySelectorAll(".a-price.priceToPay, .a-price.apexPriceToPay, .priceToPay .a-price, .apexPriceToPay .a-price")];
    const parsed = anchors.map(anchor => {
      const hidden = anchor.querySelector(".a-offscreen")?.textContent.trim() || "";
      const whole = anchor.querySelector(".a-price-whole")?.textContent.replace(/[,.\s]/g, "") || "";
      const fraction = anchor.querySelector(".a-price-fraction")?.textContent.trim() || "";
      const value = /^\$[\d,]+\.\d{2}$/.test(hidden) ? hidden.replace(/[$,]/g, "") :
        /^\d+$/.test(whole) && /^\d{2}$/.test(fraction) ? `${whole}.${fraction}` : "";
      return { anchor, cents: value ? Math.round(Number(value) * 100) : 0 };
    }).filter(item => item.cents > 0);
    if (!parsed.length || new Set(parsed.map(item => item.cents)).size !== 1) return null;
    const { anchor, cents: currentCents } = parsed[0];
    if (!anchor || currentCents <= 0) return null;
    return { asin, currentCents, anchor, eligible };
  }

  function clear() {
    clearTimeout(refreshTimer);
    tooltipEvents?.abort();
    host?.remove();
    tooltipHost?.remove();
    host = tooltipHost = null;
    renderedKey = "";
  }

  async function update(force = false) {
    const offer = readOffer();
    const key = offer ? `${offer.asin}:${offer.currentCents}:${offer.eligible}` : "";
    if (!force && key === lastKey && offer?.anchor === lastAnchor && (!host || host.isConnected)) return;
    const sameOffer = key === lastKey && offer?.anchor === lastAnchor && host?.isConnected;
    lastKey = key;
    lastAnchor = offer?.anchor;
    const currentRevision = ++revision;
    if (!sameOffer) clear();
    if (!offer) {
      clearTimeout(availabilityTimer);
      availabilityAsin = "";
      availability = "unknown";
      return;
    }
    if (!chrome.runtime?.id) { clear(); observer.disconnect(); return; }
    if (offer.asin !== availabilityAsin) {
      clearTimeout(availabilityTimer);
      availabilityAsin = offer.asin;
      availabilitySince = Date.now();
      availability = "loading";
    }
    let response;
    try {
      response = await chrome.runtime.sendMessage({ type: "TRUEDEAL_GET_DISCOUNT", asin: offer.asin, currentCents: offer.currentCents });
    } catch { return; }
    const latest = readOffer();
    if (revision !== currentRevision || latest?.asin !== offer.asin || latest?.currentCents !== offer.currentCents || latest?.eligible !== offer.eligible) return;
    const result = response;
    if (!result) {
      const wait = 6000 - (Date.now() - availabilitySince);
      if (wait > 0) {
        clearTimeout(availabilityTimer);
        availabilityTimer = setTimeout(() => update(true), wait);
        return;
      }
      availability = "unavailable";
      if (sameOffer && renderedKey === "unavailable") return;
      clear();
      showKeepaPrompt(latest.anchor);
      renderedKey = "unavailable";
      return;
    }
    availability = "ready";
    clearTimeout(availabilityTimer);
    if (!offer.eligible) { clear(); return; }
    const remaining = Math.min(result.sourceCapturedAt + 600_000, result.sourceUpdatedAt + 172_800_000) - Date.now();
    if (remaining <= 0) { clear(); return; }
    const nextRenderedKey = JSON.stringify([result.period, result.method, result.referenceCents, result.recordedDays, result.percentage]);
    if (sameOffer && renderedKey === nextRenderedKey) {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { clear(); update(true); }, remaining);
      return;
    }
    clear();
    renderedKey = nextRenderedKey;
    const percentage = result.percentage;
    const label = result.method === "low" ? "low" : result.method;
    const explanation = `${result.period}-day ${label}: $${(result.referenceCents / 100).toFixed(2)}\nBased on ${result.recordedDays} days of Keepa's daily lowest Buy Box prices.\nIncludes shipping; excludes coupons and tax.`;
    host = document.createElement("span");
    host.dataset.truedeal = "badge";
    const shadow = host.attachShadow({ mode: "open" });
    const badge = document.createElement("span");
    badge.textContent = result.method === "low"
      ? (result.currentCents === result.referenceCents ? `TrueDeal at ${result.period}-day low` : `TrueDeal ${Math.abs(percentage) < 0.05 ? "<0.1" : Math.abs(percentage).toFixed(1)}% ${percentage > 0 ? "below" : "above"} ${result.period}-day low`)
      : percentage >= 0 ? `TrueDeal ${percentage.toFixed(1)}% off` : `TrueDeal ${Math.abs(percentage).toFixed(1)}% above ${label}`;
    badge.setAttribute("aria-label", `${badge.textContent}. ${explanation}`);
    badge.tabIndex = 0;
    badge.className = "badge";
    tooltipHost = document.createElement("div");
    tooltipHost.dataset.truedeal = "tooltip";
    const tooltipShadow = tooltipHost.attachShadow({ mode: "open" });
    const tooltip = document.createElement("div");
    tooltip.className = "tooltip";
    tooltip.setAttribute("aria-hidden", "true");
    const reference = document.createElement("div");
    reference.className = "reference";
    const referenceLabel = document.createElement("span");
    referenceLabel.textContent = `${result.period}-day ${label}`;
    const referencePrice = document.createElement("strong");
    referencePrice.textContent = `$${(result.referenceCents / 100).toFixed(2)}`;
    reference.append(referenceLabel, referencePrice);
    const detail = document.createElement("div");
    detail.className = "detail";
    detail.textContent = `${result.recordedDays} days of Keepa Buy Box lows · Shipping included`;
    const footnote = document.createElement("div");
    footnote.className = "footnote";
    footnote.textContent = "Excludes coupons and tax";
    tooltip.append(reference, detail, footnote);
    const style = document.createElement("style");
    style.textContent = `
      :host { display: inline-block; margin-inline-start: 8px; vertical-align: middle; }
      .badge { display: inline-block; padding: 4px 8px; border: 0; border-radius: 6px; font: 600 12px/1.4 system-ui, sans-serif; color: ${percentage >= 0 ? "#125d3a" : "#754500"}; background: ${percentage >= 0 ? "#e8f5ed" : "#fff4df"}; cursor: default; }
      .badge:focus-visible { outline: 2px solid #17623b; outline-offset: 2px; }
    `;
    const tooltipStyle = document.createElement("style");
    tooltipStyle.textContent = `
      :host { all: initial; display: none; position: fixed; z-index: 2147483647; pointer-events: none; }
      .tooltip { box-sizing: border-box; width: 270px; max-width: calc(100vw - 16px); padding: 15px 16px; border-radius: 12px; background: #142b21; color: #fff; font: 400 12px/1.5 system-ui, sans-serif; text-align: left; box-shadow: 0 8px 24px #10251c40; }
      .reference { display:flex; align-items:baseline; justify-content:space-between; gap:12px; font-weight:600; color:#d1e8d9; }
      .reference strong { color:#fff; font-size:18px; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
      .detail { color:#d1e8d9; margin-top:9px; }
      .footnote { color:#aac8b5; margin-top:3px; }
    `;
    shadow.append(style, badge);
    tooltipShadow.append(tooltipStyle, tooltip);
    latest.anchor.after(host);
    document.body.append(tooltipHost);
    tooltipEvents = new AbortController();
    const options = { signal: tooltipEvents.signal };
    function positionTooltip() {
      if (tooltipHost.style.display !== "block") return;
      const anchor = badge.getBoundingClientRect();
      const box = tooltipHost.getBoundingClientRect();
      tooltipHost.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - box.width - 8))}px`;
      tooltipHost.style.top = `${Math.max(8, anchor.bottom + 6 + box.height <= innerHeight ? anchor.bottom + 6 : anchor.top - box.height - 6)}px`;
    }
    function showTooltip() { tooltipHost.style.display = "block"; positionTooltip(); }
    function hideTooltip() {
      if (!badge.matches(":hover") && !badge.matches(":focus")) tooltipHost.style.display = "none";
    }
    badge.addEventListener("mouseenter", showTooltip, options);
    badge.addEventListener("mouseleave", hideTooltip, options);
    badge.addEventListener("focus", showTooltip, options);
    badge.addEventListener("blur", hideTooltip, options);
    window.addEventListener("scroll", positionTooltip, { ...options, capture: true });
    window.addEventListener("resize", positionTooltip, options);
    refreshTimer = setTimeout(() => { clear(); update(true); }, remaining);
  }

  function showKeepaPrompt(anchor) {
    host = document.createElement("span");
    host.dataset.truedeal = "badge";
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host { display:inline-block; margin-inline-start:8px; vertical-align:middle; }
      a { display:inline-block; padding:4px 8px; border-radius:6px; color:#125d3a; background:#e8f5ed; font:600 12px/1.4 system-ui,sans-serif; text-decoration:none; }
      a:hover { background:#d7eddf; text-decoration:underline; }
      a:focus-visible { outline:2px solid #17623b; outline-offset:2px; }
    `;
    const link = document.createElement("a");
    link.href = "https://chromewebstore.google.com/detail/keepa-amazon-price-tracke/neebplgakaahbhdphmkckjjcegoiijjo";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Keepa price history unavailable";
    shadow.append(style, link);
    anchor.after(host);
    tooltipHost = document.createElement("div");
    tooltipHost.dataset.truedeal = "tooltip";
    const popup = tooltipHost.attachShadow({ mode: "open" });
    const popupStyle = document.createElement("style");
    popupStyle.textContent = `
      :host { all:initial; display:none; position:fixed; z-index:2147483647; }
      .card { box-sizing:border-box; width:250px; max-width:calc(100vw - 16px); padding:15px 16px; border-radius:12px; background:#142b21; box-shadow:0 8px 24px #10251c40; color:#fff; font:400 12px/1.5 system-ui,sans-serif; }
      strong { display:block; font-size:13px; } p { margin:5px 0 9px; color:#c7dfcf; } a { color:#a6e8be; font-weight:700; text-decoration:none; } a:hover { text-decoration:underline; } a:focus-visible { outline:2px solid #a6e8be; outline-offset:3px; }
    `;
    const card = document.createElement("div");
    card.className = "card";
    const heading = document.createElement("strong");
    heading.textContent = "Keepa price history unavailable";
    const description = document.createElement("p");
    description.textContent = "Check that Keepa is installed and enabled, then refresh this page.";
    const action = link.cloneNode(false);
    action.textContent = "Get Keepa ↗";
    card.append(heading, description, action);
    popup.append(popupStyle, card);
    document.body.append(tooltipHost);
    tooltipEvents = new AbortController();
    const options = { signal: tooltipEvents.signal };
    let closeTimer;
    function show() {
      clearTimeout(closeTimer);
      tooltipHost.style.display = "block";
      const badgeBox = link.getBoundingClientRect();
      const box = tooltipHost.getBoundingClientRect();
      tooltipHost.style.left = `${Math.max(8, Math.min(badgeBox.left, innerWidth - box.width - 8))}px`;
      tooltipHost.style.top = `${Math.max(8, badgeBox.bottom + 4 + box.height <= innerHeight ? badgeBox.bottom + 4 : badgeBox.top - box.height - 4)}px`;
    }
    function close() { closeTimer = setTimeout(() => { if (tooltipHost) tooltipHost.style.display = "none"; }, 150); }
    link.addEventListener("mouseenter", show, options);
    link.addEventListener("focus", show, options);
    link.addEventListener("mouseleave", close, options);
    link.addEventListener("blur", close, options);
    tooltipHost.addEventListener("mouseenter", show, options);
    tooltipHost.addEventListener("mouseleave", close, options);
    tooltipHost.addEventListener("focusin", show, options);
    tooltipHost.addEventListener("focusout", close, options);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; update(); }, 100);
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.type === "TRUEDEAL_HISTORY_AVAILABLE" && message.asin === readOffer()?.asin) update(true);
    if (message.type === "TRUEDEAL_GET_AVAILABILITY") respond({ availability });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.period || changes.method)) update(true);
  });
  const observer = new MutationObserver(records => {
    const relevant = records.some(record => !host?.contains(record.target));
    if (relevant) {
      const offer = readOffer();
      if (!offer || `${offer.asin}:${offer.currentCents}:${offer.eligible}` !== lastKey) { revision++; clear(); }
      schedule();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["value", "data-asin"] });
  window.addEventListener("focus", () => update(true));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(true); });
  update();
})();
