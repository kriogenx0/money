import { getDb } from "./db";
import type { Cadence, RecurringInput, Verdict } from "./recurring";
import type { SpendGroup } from "./categories";

export type Category = { id: number; name: string; color: string; excluded: number; spend_group: SpendGroup };

export type TxRow = {
  transaction_id: string;
  date: string;
  name: string;
  merchant_name: string | null;
  amount: number;
  pending: number;
  account_id: string;
  account_name: string | null;
  account_mask: string | null;
  plaid_detailed: string | null;
  category_id: number | null;
  category_source: "manual" | "rule" | "plaid" | "default";
  /** Essential or extra: your choice on this transaction, else its category's group. */
  spend_group: SpendGroup;
  group_source: "manual" | "category";
  /** 1 when the category is "not spending" (income, transfers), where the group doesn't apply. */
  category_excluded: number;
};

// A transaction's effective category: your manual choice, else the automatic one.
const EFFECTIVE = "coalesce(t.user_category_id, t.auto_category_id)";
// A transaction's effective group, for queries that join its category as c. Never alias it as
// "spend_group": SQLite's GROUP BY would pick the category's column instead of the alias.
const GROUP = "coalesce(t.user_spend_group, c.spend_group)";

export function listCategories(): Category[] {
  return getDb().prepare("SELECT id, name, color, excluded, spend_group FROM categories ORDER BY excluded, name").all() as Category[];
}

export function listMonths(): string[] {
  const rows = getDb()
    .prepare("SELECT DISTINCT substr(date, 1, 7) AS m FROM transactions ORDER BY m DESC")
    .all() as { m: string }[];
  return rows.map((r) => r.m);
}

export type AccountOption = { account_id: string; name: string; mask: string | null; institution_name: string | null };

/** Every connected account, for the account filter. */
export function listAccounts(): AccountOption[] {
  return getDb()
    .prepare(
      `SELECT a.account_id, a.name, a.mask, i.institution_name
       FROM accounts a JOIN items i ON i.item_id = a.item_id
       ORDER BY i.institution_name, a.name, a.mask`,
    )
    .all() as AccountOption[];
}

/** Month filter plus optional account (account_id), shared by the list and the totals. */
function monthWhere(month: string, accountId?: string) {
  const params: (string | number)[] = [month];
  let where = "substr(t.date, 1, 7) = ?";
  if (accountId) {
    where += " AND t.account_id = ?";
    params.push(accountId);
  }
  return { where, params };
}

export function listTransactions(
  month: string,
  filter: { categoryId?: number; accountId?: string; group?: SpendGroup } = {},
): TxRow[] {
  const { where: base, params } = monthWhere(month, filter.accountId);
  let where = base;
  if (filter.categoryId) {
    where += ` AND ${EFFECTIVE} = ?`;
    params.push(filter.categoryId);
  }
  if (filter.group) {
    where += ` AND c.excluded = 0 AND ${GROUP} = ?`;
    params.push(filter.group);
  }
  return getDb()
    .prepare(
      `SELECT t.transaction_id, t.date, t.name, t.merchant_name, t.amount, t.pending, t.plaid_detailed, t.account_id,
              a.name AS account_name, a.mask AS account_mask,
              ${EFFECTIVE} AS category_id,
              CASE WHEN t.user_category_id IS NOT NULL THEN 'manual' ELSE coalesce(t.auto_source, 'default') END AS category_source,
              coalesce(${GROUP}, 'extra') AS spend_group,
              CASE WHEN t.user_spend_group IS NOT NULL THEN 'manual' ELSE 'category' END AS group_source,
              coalesce(c.excluded, 0) AS category_excluded
       FROM transactions t LEFT JOIN accounts a ON a.account_id = t.account_id
       LEFT JOIN categories c ON c.id = ${EFFECTIVE}
       WHERE ${where}
       ORDER BY t.date DESC, t.rowid DESC`,
    )
    .all(...params) as TxRow[];
}

export type CategoryTotal = {
  id: number;
  name: string;
  color: string;
  excluded: number;
  spend_group: SpendGroup;
  total: number;
  count: number;
};

/** Positive amounts are money out in Plaid's convention; refunds reduce a category's total. */
export function categoryTotals(month: string, accountId?: string): CategoryTotal[] {
  const { where, params } = monthWhere(month, accountId);
  return getDb()
    .prepare(
      `SELECT c.id, c.name, c.color, c.excluded, c.spend_group, sum(t.amount) AS total, count(*) AS count
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE}
       WHERE ${where}
       GROUP BY c.id ORDER BY c.excluded, total DESC`,
    )
    .all(...params) as CategoryTotal[];
}

/** The `count` months up to and including `month`, oldest first ("2026-01"…). */
export function monthsEnding(month: string, count: number): string[] {
  const [y, m] = month.split("-").map(Number);
  const months: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

export type GroupMonth = { month: string; essential: number; extra: number };

/**
 * Spending per month split into essentials and extras, oldest first, for the `count` months up to
 * and including `month`. "Not spending" categories are left out; refunds reduce their group.
 */
export function groupTotalsByMonth(month: string, count = 12): GroupMonth[] {
  const months = monthsEnding(month, count);
  const rows = getDb()
    .prepare(
      `SELECT substr(t.date, 1, 7) AS month, ${GROUP} AS grp, sum(t.amount) AS total
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE} AND c.excluded = 0
       WHERE substr(t.date, 1, 7) BETWEEN ? AND ?
       GROUP BY month, grp`,
    )
    .all(months[0], months[months.length - 1]) as { month: string; grp: SpendGroup; total: number }[];
  const byMonth = new Map(months.map((mo) => [mo, { month: mo, essential: 0, extra: 0 }]));
  for (const r of rows) {
    const entry = byMonth.get(r.month);
    // Refunds can make a month negative; show that as zero spending rather than a negative bar.
    if (entry) entry[r.grp] = Math.max(0, r.total);
  }
  return [...byMonth.values()];
}

export type GroupCategoryTotal = { id: number; name: string; color: string; spend_group: SpendGroup; total: number; count: number };

/** A month's spending by group and category; a moved transaction counts in the group it was moved to. */
export function groupCategoryTotals(month: string): GroupCategoryTotal[] {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.name, c.color, ${GROUP} AS grp, sum(t.amount) AS total, count(*) AS count
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE} AND c.excluded = 0
       WHERE substr(t.date, 1, 7) = ?
       GROUP BY c.id, grp HAVING total > 0 ORDER BY total DESC`,
    )
    .all(month) as (Omit<GroupCategoryTotal, "spend_group"> & { grp: SpendGroup })[];
  return rows.map(({ grp, ...r }) => ({ ...r, spend_group: grp }));
}

/** Biggest merchants in one group for a month. */
export function topMerchants(month: string, group: SpendGroup, limit = 8) {
  return getDb()
    .prepare(
      `SELECT coalesce(t.merchant_name, t.name) AS merchant, sum(t.amount) AS total, count(*) AS count
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE} AND c.excluded = 0
       WHERE substr(t.date, 1, 7) = ? AND ${GROUP} = ?
       GROUP BY merchant HAVING total > 0 ORDER BY total DESC LIMIT ?`,
    )
    .all(month, group, limit) as { merchant: string; total: number; count: number }[];
}

export type CashFlowMonth = { month: string; moneyIn: number; moneyOut: number };

/**
 * Money in (the Income category) and money out (all spending, net of refunds) per month, oldest
 * first. Transfers and card payments are neither, so moving money between your own accounts
 * doesn't count twice.
 */
export function cashFlowByMonth(month: string, count = 12): CashFlowMonth[] {
  const months = monthsEnding(month, count);
  const rows = getDb()
    .prepare(
      `SELECT substr(t.date, 1, 7) AS month,
              -sum(CASE WHEN c.name = 'Income' THEN t.amount ELSE 0 END) AS money_in,
              sum(CASE WHEN c.excluded = 0 THEN t.amount ELSE 0 END) AS money_out
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE}
       WHERE substr(t.date, 1, 7) BETWEEN ? AND ?
       GROUP BY month`,
    )
    .all(months[0], months[months.length - 1]) as { month: string; money_in: number; money_out: number }[];
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  return months.map((mo) => ({
    month: mo,
    // 0 + avoids showing "-$0.00" for an empty month.
    moneyIn: 0 + Math.max(0, byMonth.get(mo)?.money_in ?? 0),
    moneyOut: 0 + Math.max(0, byMonth.get(mo)?.money_out ?? 0),
  }));
}

/** Where a month's income came from, by payer. */
export function incomeSources(month: string) {
  return getDb()
    .prepare(
      `SELECT coalesce(t.merchant_name, t.name) AS source, -sum(t.amount) AS total, count(*) AS count
       FROM transactions t JOIN categories c ON c.id = ${EFFECTIVE} AND c.name = 'Income'
       WHERE substr(t.date, 1, 7) = ?
       GROUP BY source HAVING total > 0 ORDER BY total DESC`,
    )
    .all(month) as { source: string; total: number; count: number }[];
}

export type Item = {
  item_id: string;
  institution_name: string | null;
  is_demo: number;
  last_synced_at: string | null;
  last_error: string | null;
  accounts: { account_id: string; name: string; mask: string | null; subtype: string | null }[];
  transaction_count: number;
};

export function listItems(): Item[] {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT i.item_id, i.institution_name, i.is_demo, i.last_synced_at, i.last_error,
              (SELECT count(*) FROM transactions t WHERE t.item_id = i.item_id) AS transaction_count
       FROM items i ORDER BY i.created_at`,
    )
    .all() as Omit<Item, "accounts">[];
  const accounts = db.prepare("SELECT account_id, name, mask, subtype FROM accounts WHERE item_id = ? ORDER BY name");
  return items.map((i) => ({ ...i, accounts: accounts.all(i.item_id) as Item["accounts"] }));
}

export function recentWebhooks(limit = 20) {
  return getDb()
    .prepare(
      "SELECT id, received_at, webhook_type, webhook_code, item_id, verified FROM webhook_events ORDER BY id DESC LIMIT ?",
    )
    .all(limit) as {
    id: number;
    received_at: string;
    webhook_type: string | null;
    webhook_code: string | null;
    item_id: string | null;
    verified: number;
  }[];
}

/**
 * How long after a purchase the app first saw it. Uses Plaid's authorized time when present,
 * otherwise the end of the transaction date (so this undercounts delay for date-only rows).
 * Skips the initial history import, which would look like huge delays.
 */
export function latencyStats() {
  return getDb()
    .prepare(
      `WITH firsts AS (SELECT item_id, min(started_at) AS first_sync FROM sync_runs GROUP BY item_id),
       d AS (
         SELECT (julianday(t.first_seen_at) - julianday(coalesce(t.authorized_datetime, t.date || ' 23:59:59'))) * 24 AS hours
         FROM transactions t JOIN items i ON i.item_id = t.item_id AND i.is_demo = 0
         JOIN firsts f ON f.item_id = t.item_id
         WHERE t.first_seen_at > datetime(f.first_sync, '+1 hour')
       )
       SELECT count(*) AS n, avg(hours) AS avg_hours, max(hours) AS max_hours FROM d`,
    )
    .get() as { n: number; avg_hours: number | null; max_hours: number | null };
}

export function listRules() {
  return getDb()
    .prepare(
      `SELECT r.id, r.pattern, r.category_id, c.name AS category_name, c.color,
              (SELECT count(*) FROM transactions t
               WHERE instr(lower(coalesce(t.merchant_name,'') || ' ' || t.name), lower(r.pattern)) > 0) AS matches
       FROM rules r JOIN categories c ON c.id = r.category_id ORDER BY r.id DESC`,
    )
    .all() as { id: number; pattern: string; category_id: number; category_name: string; color: string; matches: number }[];
}

/** Posted transactions from the last 13 months, enough to see a yearly charge twice. */
export function recurringInputs(): RecurringInput[] {
  return getDb()
    .prepare(
      `SELECT t.transaction_id, t.date, t.name, t.merchant_name, t.amount, c.name AS category_name, c.excluded AS category_excluded
       FROM transactions t LEFT JOIN categories c ON c.id = ${EFFECTIVE}
       WHERE t.pending = 0 AND t.date >= date('now', '-13 months')`,
    )
    .all() as RecurringInput[];
}

export function recurringVerdicts(): { verdicts: Map<string, Verdict>; reviewedAt: string | null; model: string | null } {
  const rows = getDb()
    .prepare("SELECT merchant_key, recurring, cadence, kind, name, note, model, reviewed_at FROM recurring_reviews")
    .all() as {
    merchant_key: string;
    recurring: number;
    cadence: Cadence | null;
    kind: string | null;
    name: string | null;
    note: string | null;
    model: string;
    reviewed_at: string;
  }[];
  const latest = rows.reduce<(typeof rows)[number] | null>((a, r) => (!a || r.reviewed_at > a.reviewed_at ? r : a), null);
  return {
    verdicts: new Map(
      rows.map((r) => [r.merchant_key, { recurring: !!r.recurring, cadence: r.cadence, kind: r.kind, name: r.name, note: r.note }]),
    ),
    reviewedAt: latest?.reviewed_at ?? null,
    model: latest?.model ?? null,
  };
}

/** Replaces all verdicts, so merchants that dropped out of the window don't linger. */
export function saveRecurringVerdicts(verdicts: Map<string, Verdict>, model: string) {
  const db = getDb();
  const insert = db.prepare(
    "INSERT INTO recurring_reviews (merchant_key, recurring, cadence, kind, name, note, model) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  db.transaction(() => {
    db.prepare("DELETE FROM recurring_reviews").run();
    for (const [key, v] of verdicts) insert.run(key, v.recurring ? 1 : 0, v.cadence, v.kind, v.name, v.note, model);
  })();
}

export function clearRecurringVerdicts() {
  getDb().prepare("DELETE FROM recurring_reviews").run();
}
