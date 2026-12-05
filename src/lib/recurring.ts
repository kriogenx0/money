/**
 * Finds recurring transactions (subscriptions, bills, paychecks) with a cheap pattern pass:
 * group by merchant, then look for a steady interval between charges. Claude can then review
 * the groups (see recurring-review.ts) and its verdict wins over the pattern pass.
 */

export type Cadence = "weekly" | "biweekly" | "semimonthly" | "monthly" | "quarterly" | "yearly";

export const CADENCES: {
  cadence: Cadence;
  label: string;
  days: number;
  min: number;
  max: number;
  /** Calendar cadences repeat on the same day of the month. */
  months?: number;
}[] = [
  { cadence: "weekly", label: "Weekly", days: 7, min: 6, max: 8 },
  { cadence: "biweekly", label: "Every 2 weeks", days: 14, min: 13, max: 15 },
  { cadence: "semimonthly", label: "Twice a month", days: 15.2, min: 12, max: 18 },
  { cadence: "monthly", label: "Monthly", days: 30.44, min: 26, max: 35, months: 1 },
  { cadence: "quarterly", label: "Quarterly", days: 91.3, min: 82, max: 100, months: 3 },
  { cadence: "yearly", label: "Yearly", days: 365.25, min: 350, max: 380, months: 12 },
];

export const cadenceLabel = (c: Cadence) => CADENCES.find((x) => x.cadence === c)?.label ?? c;

export type RecurringInput = {
  transaction_id: string;
  date: string; // YYYY-MM-DD
  name: string;
  merchant_name: string | null;
  amount: number; // Plaid convention: positive is money out
  category_name: string | null;
  /** In a "not spending" category, such as transfers and card payments. */
  category_excluded?: number | null;
};

export type MerchantGroup = {
  key: string;
  name: string;
  direction: "out" | "in";
  category: string | null;
  excluded: boolean;
  transactions: { id: string; date: string; amount: number }[]; // oldest first
};

export type PatternMatch = {
  cadence: Cadence;
  intervalDays: number;
  /** Share of gaps between charges that fit the cadence, 0 to 1. */
  regularity: number;
};

const DAY = 86_400_000;
const toDay = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY;
const fromDay = (n: number) => new Date(Math.round(n) * DAY).toISOString().slice(0, 10);

/** Same day of the month, n months later, clamped to the month's last day. */
function addMonths(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** "NETFLIX.COM 866-579-7172 CA #4821" and "Netflix.com" land in the same group. */
export function merchantKey(t: Pick<RecurringInput, "name" | "merchant_name">) {
  const base = (t.merchant_name || t.name).toLowerCase();
  return (
    base
      .replace(/\b(pos|ach|debit|credit|purchase|recurring|payment|pmt|autopay|online|web|id|ref|ppd|ccd)\b/g, " ")
      .replace(/[#*]\s*\w+/g, " ")
      .replace(/\d+/g, " ")
      .replace(/\b(www|com|net|org)\b/g, " ")
      .replace(/[^a-z&]+/g, " ")
      // Two-letter leftovers are mostly state codes ("CA") that come and go.
      .replace(/\b[a-z]{1,2}\b/g, " ")
      .replace(/\s+/g, " ")
      .trim() || base.trim()
  );
}

/** Groups transactions by merchant and by direction, so refunds don't join a subscription. */
export function groupByMerchant(txs: RecurringInput[]): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    if (t.amount === 0) continue;
    const direction = t.amount > 0 ? "out" : "in";
    const key = `${direction}:${merchantKey(t)}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, name: t.merchant_name || t.name, direction, category: t.category_name, excluded: false, transactions: [] };
      groups.set(key, g);
    }
    g.name = t.merchant_name || t.name; // most recent name reads best
    g.category = t.category_name ?? g.category;
    g.excluded = !!t.category_excluded;
    g.transactions.push({ id: t.transaction_id, date: t.date, amount: Math.abs(t.amount) });
  }
  return [...groups.values()];
}

/**
 * A group is recurring when the gaps between charges are steady. Several charges on the same
 * day count once, so a split order doesn't break a monthly pattern.
 */
export function detectPattern(g: MerchantGroup): PatternMatch | null {
  const days = [...new Set(g.transactions.map((t) => toDay(t.date)))].sort((a, b) => a - b);
  if (days.length < 2) return null;
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  const mid = median(gaps);
  // Every 2 weeks and twice a month overlap, so pick the cadence that fits the most gaps.
  let best: { c: (typeof CADENCES)[number]; fit: number } | null = null;
  for (const c of CADENCES) {
    if (mid < c.min || mid > c.max) continue;
    const fit = gaps.filter((x) => x >= c.min && x <= c.max).length / gaps.length;
    if (!best || fit > best.fit) best = { c, fit };
  }
  // Irregular gaps (a grocery run that happens to average weekly) are not a bill.
  if (!best || best.fit < 0.75) return null;
  const { c, fit } = best;
  // Yearly needs two charges; anything faster needs at least three to be more than chance,
  // except monthly, where two in a row is a useful early signal.
  if (days.length < 3 && c.cadence !== "monthly" && c.cadence !== "yearly" && c.cadence !== "quarterly") return null;
  return { cadence: c.cadence, intervalDays: mid, regularity: fit };
}

export type Verdict = {
  recurring: boolean;
  cadence: Cadence | null;
  kind: string | null;
  name: string | null;
  note: string | null;
};

export type RecurringItem = {
  key: string;
  name: string;
  direction: "out" | "in";
  category: string | null;
  /** Transfers and card payments: shown, but left out of totals so card charges don't count twice. */
  excluded: boolean;
  cadence: Cadence;
  kind: string | null;
  note: string | null;
  source: "claude" | "pattern";
  count: number;
  lastDate: string;
  lastAmount: number;
  typicalAmount: number;
  amountVaries: boolean;
  nextDate: string;
  monthlyAmount: number;
  /** Not seen for well over one interval: probably cancelled or moved. */
  stale: boolean;
  transactionIds: string[];
};

/**
 * Combines the pattern pass with Claude's verdicts. A verdict for a group wins: Claude can
 * drop a pattern match (a weekly grocery run) or add one the pattern missed.
 */
export function buildRecurring(
  groups: MerchantGroup[],
  verdicts: Map<string, Verdict>,
  today: string,
): RecurringItem[] {
  const out: RecurringItem[] = [];
  for (const g of groups) {
    const pattern = detectPattern(g);
    const v = verdicts.get(g.key);
    if (v ? !v.recurring : !pattern) continue;
    const cadence = v?.cadence ?? pattern?.cadence;
    if (!cadence) continue;
    const c = CADENCES.find((x) => x.cadence === cadence)!;
    const interval = pattern?.cadence === cadence ? pattern.intervalDays : c.days;
    const amounts = g.transactions.map((t) => t.amount);
    const typical = median(amounts);
    const last = g.transactions[g.transactions.length - 1];
    const lastDay = toDay(last.date);
    const daysSince = toDay(today) - lastDay;
    out.push({
      key: g.key,
      name: v?.name || g.name,
      direction: g.direction,
      category: g.category,
      // Income sits in a "not spending" category too, so only money out uses the flag.
      excluded: v?.kind === "transfer" || (g.direction === "out" && g.excluded),
      cadence,
      kind: v?.kind ?? null,
      note: v?.note ?? null,
      source: v ? "claude" : "pattern",
      count: g.transactions.length,
      lastDate: last.date,
      lastAmount: last.amount,
      typicalAmount: typical,
      amountVaries: Math.max(...amounts) - Math.min(...amounts) > Math.max(1, typical * 0.05),
      nextDate: c.months ? addMonths(last.date, c.months) : fromDay(lastDay + interval),
      monthlyAmount: (typical * 30.44) / c.days,
      stale: daysSince > interval * 1.5 + 7,
      transactionIds: g.transactions.map((t) => t.id),
    });
  }
  return out.sort((a, b) => b.monthlyAmount - a.monthlyAmount);
}
