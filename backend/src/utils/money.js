/**
 * Minor-unit (Paise) Financial Math Utilities
 * All monetary amounts in ERM are converted to integer minor units (1 INR = 100 Paise)
 * before performing additions, subtractions, or aggregations to prevent IEEE-754 float drift.
 */

const toPaise = (amount) => {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
};

const fromPaise = (paise) => {
  const num = Number(paise);
  if (!Number.isFinite(num)) return 0;
  return Number((Math.round(num) / 100).toFixed(2));
};

const roundCurrency = (amount) => fromPaise(toPaise(amount));

const addAmounts = (...amounts) => {
  const totalPaise = amounts.reduce((sum, val) => sum + toPaise(val), 0);
  return fromPaise(totalPaise);
};

const subtractAmounts = (a, b) => fromPaise(toPaise(a) - toPaise(b));

const sumBy = (items = [], getter = (x) => x) => {
  let totalPaise = 0;
  for (const item of items) {
    totalPaise += toPaise(typeof getter === 'function' ? getter(item) : item?.[getter]);
  }
  return fromPaise(totalPaise);
};

const pctOf = (part, total, capAt100 = false) => {
  const p = toPaise(part);
  const t = toPaise(total);
  if (t <= 0) return 0;
  const pct = Math.round((p * 100) / t);
  return capAt100 ? Math.min(100, Math.max(0, pct)) : Math.max(0, pct);
};

const exactPctOf = (part, total) => {
  const p = toPaise(part);
  const t = toPaise(total);
  if (t <= 0) return 0;
  return Number(((p * 100) / t).toFixed(1));
};

module.exports = {
  toPaise,
  fromPaise,
  roundCurrency,
  addAmounts,
  subtractAmounts,
  sumBy,
  pctOf,
  exactPctOf,
};
