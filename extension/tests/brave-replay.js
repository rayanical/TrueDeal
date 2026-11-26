export async function replayBrave(page, history, extensionPath, profilePath) {
  const browserType = page.context().browser().browserType();
  const context = await browserType.launchPersistentContext(profilePath, {
    executablePath: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
  try {
    const graph = {
      asin: history.asin, domainId: 1, p: { lastUpdate: history.lastUpdate },
      series: { BUY_BOX_SHIPPING: { isDisabled: false } },
      data: { 18: [[0, 8.49]] }, csv: { 18: history.changes }
    };
    const sourceHtml = `<!doctype html><meta charset="utf-8"><title>TrueDeal source replay</title>
      <script>
        customElements.define("kp-graph", class extends HTMLElement {
          #state = null;
          get set() { return this.#state; }
          mount(value) { this.#state = { main: value }; return this.#state; }
        });
      </script>
      <kp-graph>Replayed public price changes</kp-graph>
      <script>
        if (location.search.includes("expiring")) {
          const captured = Date.now() - 597000;
          Date.now = () => captured;
        }
        setTimeout(() => {
          const result = document.querySelector("kp-graph").mount(${JSON.stringify(graph)});
          document.documentElement.dataset.mountPreserved = String(result.main.asin === "${history.asin}");
        }, 250);
      </script>`;
    const amazonHtml = `<!doctype html><meta charset="utf-8"><title>TrueDeal Amazon replay</title>
      <input type="hidden" id="ASIN" value="${history.asin}">
      <main style="font:16px Arial;padding:40px">
        <h1>Adapter: integration replay, not a live offer</h1>
        <div id="corePrice_feature_div"></div>
        <div id="corePriceDisplay_desktop_feature_div" style="overflow:hidden; height:32px; position:relative">
          <span class="savingsPercentage">-15%</span>
          <span class="a-price priceToPay"><span class="a-offscreen"> </span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">8<span class="a-price-decimal">.</span></span><span class="a-price-fraction">49</span></span></span>
        </div>
        <div id="deliveryBlockMessage">FREE delivery Friday</div>
        <iframe src="https://keepa.com/keepaBox.html"></iframe>
      </main>`;
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.protocol === "chrome-extension:") return route.continue();
      if (url.hostname === "www.amazon.com" && url.pathname === `/dp/${history.asin}`) {
        let body = amazonHtml;
        if (url.searchParams.has("nohistory")) body = body.replace(/<iframe[^>]*><\/iframe>/, "");
        if (url.searchParams.has("expiring")) body = body.replace("keepaBox.html", "keepaBox.html?expiring=1");
        return route.fulfill({ contentType: "text/html", body });
      }
      if (url.hostname === "keepa.com" && url.pathname === "/keepaBox.html") {
        return route.fulfill({ contentType: "text/html", body: sourceHtml });
      }
      return route.abort();
    });

    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const missing = await context.newPage();
    await missing.goto(`https://www.amazon.com/dp/${history.asin}?nohistory=1`);
    const install = missing.locator('[data-truedeal="badge"] a');
    await install.waitFor({ timeout: 10000 });
    if (!await install.textContent().then(text => text.includes('unavailable'))) throw new Error('Unavailable history prompt did not appear');
    await install.hover();
    const installLink = missing.locator('[data-truedeal="tooltip"] a');
    if (!await installLink.isVisible() || !(await installLink.getAttribute('href')).includes('neebplgakaahbhdphmkckjjcegoiijjo')) throw new Error('Keepa hover link is unavailable');
    await missing.bringToFront();
    const missingTabId = await worker.evaluate(async () => (await chrome.tabs.query({active: true, currentWindow: true}))[0].id);
    const setup = await context.newPage();
    await setup.goto(new URL('popup.html', worker.url()).href);
    await setup.evaluate(async id => { chrome.tabs.query = async () => [{ id }]; await checkKeepa(); }, missingTabId);
    await setup.locator('#keepa-alert').waitFor({ state: 'visible' });
    await missing.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.src = 'https://keepa.com/keepaBox.html';
      document.body.append(frame);
    });
    await missing.waitForFunction(() => document.querySelector('[data-truedeal="badge"]')?.shadowRoot?.textContent.includes('15.0% off'));
    await setup.waitForFunction(() => document.querySelector('#keepa-alert').hidden);
    await setup.screenshot({ path: '/tmp/truedeal-investigation/popup-missing.png' });
    await setup.close();
    await missing.close();
    const probe = await context.newPage();
    await probe.goto(`https://www.amazon.com/dp/${history.asin}`);
    await probe.waitForFunction(() => document.querySelector('[data-truedeal="badge"]')?.shadowRoot?.textContent.includes("15.0%"));
    const stableOnFocus = await probe.evaluate(async () => {
      const original = document.querySelector('[data-truedeal="badge"]');
      window.dispatchEvent(new Event('focus'));
      await new Promise(resolve => setTimeout(resolve, 150));
      return original.isConnected && document.querySelector('[data-truedeal="badge"]') === original;
    });
    if (!stableOnFocus) throw new Error('Badge was replaced when the window regained focus');
    const first = await probe.evaluate(() => {
      const badge = document.querySelector('[data-truedeal="badge"]').shadowRoot.querySelector("span");
      return { text: badge.textContent, tooltip: document.querySelector('[data-truedeal="tooltip"]').shadowRoot.querySelector('.tooltip').textContent, count: document.querySelectorAll('[data-truedeal="badge"]').length };
    });
    const badge = probe.locator('[data-truedeal="badge"]').locator('.badge');
    const tooltip = probe.locator('[data-truedeal="tooltip"]').locator('.tooltip');
    if (await badge.evaluate(node => getComputedStyle(node).cursor) !== "default") throw new Error("Badge has an unexpected cursor");
    if (await tooltip.isVisible()) throw new Error("Tooltip appeared before interaction");
    await badge.hover();
    if (!await tooltip.isVisible()) throw new Error("Tooltip did not appear on hover");
    const box = await tooltip.boundingBox();
    const priceBox = await probe.locator('#corePriceDisplay_desktop_feature_div').boundingBox();
    if (box.y + box.height <= priceBox.y + priceBox.height) throw new Error("Tooltip did not extend outside the clipped price region");
    await probe.mouse.move(0, 0);
    if (await tooltip.isVisible()) throw new Error("Tooltip stayed visible after hover");
    await badge.focus();
    if (!await tooltip.isVisible()) throw new Error("Tooltip did not appear on keyboard focus");
    await badge.blur();
    const popup = await context.newPage();
    await popup.goto(new URL('popup.html', worker.url()).href);
    await popup.locator('#period summary').click();
    await popup.locator('#period button[data-value="30"]').click();
    await popup.locator('#method summary').click();
    await popup.locator('#method button[data-value="low"]').click();
    await probe.waitForFunction(() => document.querySelector('[data-truedeal="badge"]')?.shadowRoot?.textContent.includes('30-day low'));
    const selectedLow = await probe.locator('[data-truedeal="badge"] .badge').textContent();
    await popup.reload();
    await popup.waitForFunction(() => document.querySelector('#period-value').textContent === '30 days' && document.querySelector('#method-value').textContent === 'Lowest');
    await popup.screenshot({ path: '/tmp/truedeal-investigation/popup.png' });
    await worker.evaluate(() => chrome.storage.local.set({ period: 90, method: 'median' }));
    await probe.waitForFunction(() => document.querySelector('[data-truedeal="badge"]')?.shadowRoot?.textContent.includes('15.0% off'));
    const keepa = probe.frames().find(frame => frame.url().startsWith("https://keepa.com/"));
    const delayedMountPreserved = await keepa.evaluate(() => document.documentElement.dataset.mountPreserved === "true");

    await probe.evaluate(() => {
      const old = document.querySelector(".priceToPay");
      const replacement = old.cloneNode(true);
      replacement.id = "replacement-price";
      old.before(replacement);
    });
    await probe.waitForFunction(() => document.querySelector("#replacement-price").nextElementSibling?.dataset.truedeal === "badge");
    const anchorReplaced = true;
    await probe.screenshot({ path: "/tmp/truedeal-investigation/brave-replay.png", fullPage: true });

    await keepa.evaluate(() => { window.historyRequests = 0; document.addEventListener("truedeal:request-history", () => window.historyRequests++); });
    await probe.evaluate(() => document.querySelector("#ASIN").setAttribute("value", "B000000001"));
    await probe.waitForFunction(() => !document.querySelector('[data-truedeal="badge"]'));
    await probe.waitForTimeout(1000);
    const requests = await keepa.evaluate(() => window.historyRequests);
    if (requests > 2) throw new Error(`Variant mismatch repeatedly requested history: ${requests} requests`);
    const variantCleared = true;

    const empty = await context.newPage();
    await empty.goto(`https://www.amazon.com/dp/${history.asin}?nohistory=1`);
    await empty.waitForSelector("#corePriceDisplay_desktop_feature_div");
    await empty.waitForTimeout(1000);
    const noHistoryHidden = await empty.locator('[data-truedeal="badge"]').count() === 0;

    const expiring = await context.newPage();
    await expiring.goto(`https://www.amazon.com/dp/${history.asin}?expiring=1`);
    await expiring.waitForFunction(() => !!document.querySelector('[data-truedeal="badge"]'));
    await expiring.waitForFunction(() => !document.querySelector('[data-truedeal="badge"]'), undefined, { timeout: 7000 });
    const expiredHistoryHidden = true;

    const errors = [];
    probe.on("pageerror", error => errors.push(error.message));
    await worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
    await probe.evaluate(() => window.dispatchEvent(new Event("focus")));
    await probe.waitForTimeout(250);
    if (errors.some(error => /Extension context invalidated/i.test(error))) throw new Error("Reload left an uncaught invalidated context error");

    return {
      browser: "Brave",
      mode: "offline replay of real captured history through the installed extension; no live provider request",
      first, selectedLow, delayedMountPreserved, anchorReplaced, variantCleared, noHistoryHidden, expiredHistoryHidden,
      screenshot: "/tmp/truedeal-investigation/brave-replay.png"
    };
  } finally { await context.close(); }
}
