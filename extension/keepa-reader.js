(() => {
  const eventName = "truedeal:keepa-history";
  let previous = "";
  let scheduled = false;

  function publish(force = false) {
    for (const element of document.querySelectorAll("kp-graph")) {
      const graph = element.set?.main;
      const series = graph?.series?.BUY_BOX_SHIPPING;
      if (!graph || graph.domainId !== 1 || !/^[A-Z0-9]{10}$/.test(graph.asin) ||
          !series || series.isDisabled || !graph.data?.[18]?.some(point => point && point[1] != null)) continue;
      const changes = graph.csv?.[18];
      if (!Array.isArray(changes) || changes.length % 3 || changes.length > 150_000 || !Number.isFinite(graph.p?.lastUpdate)) continue;
      const signature = `${graph.asin}:${graph.p.lastUpdate}:${changes.length}:${changes.slice(-6).join(",")}`;
      if (!force && previous === signature) return;
      previous = signature;
      const detail = JSON.stringify({
        asin: graph.asin,
        domainId: graph.domainId,
        series: "BUY_BOX_SHIPPING",
        changes: [...changes],
        lastUpdate: graph.p.lastUpdate,
        capturedAt: Date.now()
      });
      document.dispatchEvent(new CustomEvent(eventName, { detail }));
      return;
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; publish(); }, 100);
  }

  document.addEventListener("truedeal:request-history", () => publish(true));
  const observer = new MutationObserver(schedule);
  observer.observe(document, { childList: true, subtree: true });
  customElements.whenDefined("kp-graph").then(() => {
    const prototype = customElements.get("kp-graph")?.prototype;
    const mount = prototype && Object.getOwnPropertyDescriptor(prototype, "mount");
    if (typeof mount?.value === "function") {
      Object.defineProperty(prototype, "mount", {
        ...mount,
        value: function (...args) {
          const result = Reflect.apply(mount.value, this, args);
          schedule();
          return result;
        }
      });
    }
    schedule();
  });
  schedule();
})();
