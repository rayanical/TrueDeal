const MINUTE = 60_000;
const DAY = 86_400_000;
const KEEPA_EPOCH = Date.UTC(2011, 0, 1);

export function validateHistory(value, now = Date.now()) {
  if (!value || !/^[A-Z0-9]{10}$/.test(value.asin) || value.domainId !== 1 ||
      value.series !== "BUY_BOX_SHIPPING" || !Array.isArray(value.changes) ||
      !value.changes.length || value.changes.length % 3 || value.changes.length > 150_000 ||
      !Number.isFinite(value.lastUpdate) || !Number.isFinite(value.capturedAt)) return null;
  const updatedAt = KEEPA_EPOCH + value.lastUpdate * MINUTE;
  if (updatedAt > now + 5 * MINUTE || now - updatedAt > 2 * DAY ||
      Math.abs(now - value.capturedAt) > 10 * MINUTE) return null;

  let previous = -Infinity;
  for (let i = 0; i < value.changes.length; i += 3) {
    const [time, price, shipping] = value.changes.slice(i, i + 3);
    if (!Number.isInteger(time) || time < 0 || time <= previous ||
        !Number.isInteger(price) || !Number.isInteger(shipping) ||
        price > 100_000_000 || shipping > 100_000_000 ||
        KEEPA_EPOCH + time * MINUTE > updatedAt + 5 * MINUTE) return null;
    previous = time;
  }
  return value;
}

export function historicalBaseline(value, now = Date.now(), settings = {}) {
  const history = validateHistory(value, now);
  if (!history) return null;
  const period = settings.period === 30 ? 30 : 90;
  const method = ["median", "average", "low"].includes(settings.method) ? settings.method : "median";
  const endDate = new Date(now);
  endDate.setHours(0, 0, 0, 0);
  const end = endDate.getTime();
  const startDate = new Date(end);
  startDate.setDate(startDate.getDate() - period);
  const start = startDate.getTime();
  const observedUntil = Math.min(end, KEEPA_EPOCH + history.lastUpdate * MINUTE);
  const days = [];

  for (let day = start; day < end;) {
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    const stop = next.getTime();
    const date = new Date(day).toLocaleDateString("en-CA");
    const durationOfDay = stop - day;
    const dayStart = day;
    day = stop;
    if (stop > observedUntil) continue;
    let low = Infinity;
    let covered = 0;
    for (let i = 0; i < history.changes.length; i += 3) {
      const [minute, price, shipping] = history.changes.slice(i, i + 3);
      const from = KEEPA_EPOCH + minute * MINUTE;
      const until = i + 3 < history.changes.length
        ? KEEPA_EPOCH + history.changes[i + 3] * MINUTE : observedUntil;
      const duration = Math.min(until, stop) - Math.max(from, dayStart);
      if (duration > 0 && price > 0 && shipping >= 0) {
        low = Math.min(low, price + shipping);
        covered += duration;
      }
    }
    if (covered === durationOfDay && Number.isFinite(low)) days.push({ date, cents: low });
  }

  if (days.length < 7) return null;
  const sorted = days.map(day => day.cents).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const medianCents = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const referenceCents = method === "low" ? sorted[0] : method === "average"
    ? sorted.reduce((sum, cents) => sum + cents, 0) / sorted.length : medianCents;
  return {
    asin: history.asin,
    domainId: history.domainId,
    medianCents,
    referenceCents,
    period,
    method,
    recordedDays: days.length,
    windowStart: startDate.toLocaleDateString("en-CA"),
    windowEnd: new Date(end - 1).toLocaleDateString("en-CA"),
    sourceCapturedAt: history.capturedAt,
    sourceUpdatedAt: KEEPA_EPOCH + history.lastUpdate * MINUTE
  };
}

export function calculateDiscount(currentCents, baseline) {
  if (!baseline || !Number.isInteger(currentCents) || currentCents <= 0 || baseline.referenceCents <= 0) return null;
  return { ...baseline, currentCents, percentage: 100 * (1 - currentCents / baseline.referenceCents) };
}
