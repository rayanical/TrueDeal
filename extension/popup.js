const alertBox = document.querySelector("#keepa-alert");
const status = document.querySelector("#status");
const menus = [...document.querySelectorAll(".select")];

function select(menu, value) {
  const selected = menu.querySelector(`[data-value="${value}"]`);
  if (!selected) return;
  menu.querySelector("summary span").textContent = selected.textContent;
  menu.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button === selected)));
}

async function checkKeepa() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = tab?.id == null ? null : await chrome.tabs.sendMessage(tab.id, { type: "TRUEDEAL_GET_AVAILABILITY" }, { frameId: 0 });
    alertBox.hidden = result?.availability !== "unavailable";
  } catch { alertBox.hidden = true; }
}

async function load() {
  try {
    const settings = await chrome.storage.local.get({ period: 90, method: "median" });
    select(document.querySelector("#period"), [30, 90].includes(settings.period) ? settings.period : 90);
    select(document.querySelector("#method"), ["median", "average", "low"].includes(settings.method) ? settings.method : "median");
    menus.forEach(menu => { menu.inert = false; });
  } catch { status.textContent = "Couldn’t load settings. Reopen TrueDeal to try again."; }
}

for (const menu of menus) {
  menu.addEventListener("toggle", () => { if (menu.open) menus.filter(other => other !== menu).forEach(other => { other.open = false; }); });
  menu.addEventListener("click", async event => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    const value = menu.id === "period" ? Number(button.dataset.value) : button.dataset.value;
    select(menu, value);
    menu.open = false;
    menu.querySelector("summary").focus();
    try { await chrome.storage.local.set({ [menu.id]: value }); status.textContent = ""; }
    catch { status.textContent = "Couldn’t save settings. Please try again."; }
  });
}
document.addEventListener("click", event => menus.forEach(menu => { if (!menu.contains(event.target)) menu.open = false; }));
document.addEventListener("keydown", event => { if (event.key === "Escape") menus.forEach(menu => { if (menu.open) { menu.open = false; menu.querySelector("summary").focus(); } }); });
load();
checkKeepa();
setInterval(checkKeepa, 1500);
