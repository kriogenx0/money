import Link from "next/link";
import SpendGroupToggle from "@/components/SpendGroupToggle";
import TransactionCategory from "@/components/TransactionCategory";
import { GROUP_LABELS, isSpendGroup, type SpendGroup } from "@/lib/categories";
import {
  groupCategoryTotals,
  groupTotalsByMonth,
  listCategories,
  listMonths,
  listTransactions,
  topMerchants,
  type GroupCategoryTotal,
} from "@/lib/queries";
import { currentMonth, money, monthLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

type Search = { month?: string; group?: string };

const shortMonth = (m: string) => monthLabel(m).slice(0, 3);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default async function EssentialsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const months = listMonths();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : months[0] ?? currentMonth();
  const group: SpendGroup = isSpendGroup(sp.group) ? sp.group : "extra";

  if (months.length === 0) {
    return (
      <>
        <h1>Essentials vs extras</h1>
        <div className="card">
          <p>No transactions yet.</p>
          <p>
            <Link href="/accounts">Connect a bank or load sample data</Link> to get started.
          </p>
        </div>
      </>
    );
  }

  const categories = listCategories();
  const trend = groupTotalsByMonth(month, 12);
  const current = trend[trend.length - 1];
  const total = current.essential + current.extra;
  const gap = current.extra - current.essential;

  // Average over the previous three months that had any spending, so months before your history don't count.
  const previous = trend.slice(-4, -1).filter((t) => t.essential + t.extra > 0);
  const avg = (k: SpendGroup) => (previous.length ? previous.reduce((s, t) => s + t[k], 0) / previous.length : null);
  const avgExtra = avg("extra");
  const avgEssential = avg("essential");

  const byCategory = groupCategoryTotals(month);
  const merchants = topMerchants(month, group);
  const transactions = listTransactions(month, { group });
  const trendMax = Math.max(1, ...trend.map((t) => t.essential + t.extra));
  const link = (o: { month?: string; group?: SpendGroup }) =>
    `/essentials?${new URLSearchParams({ month: o.month ?? month, group: o.group ?? group })}`;

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Essentials vs extras · {monthLabel(month)}</h1>
        <form className="row">
          <select name="month" defaultValue={month} aria-label="Month">
            {months.map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
          <input type="hidden" name="group" value={group} />
          <button type="submit">Show</button>
        </form>
      </div>
      <p className="muted small">
        Essentials are what you need (rent, utilities, groceries, insurance). Extras are what you choose to buy (dining
        out, shopping, entertainment). Set each category on the <Link href="/categories">Categories</Link> page, or
        click the tag on any transaction to move just that one.
      </p>

      <div className="stats">
        <Link href={link({ group: "essential" })} className="card stat" style={{ color: "inherit" }}>
          <div className="label">
            <span className="dot" style={{ background: "var(--essential)" }} />
            Essentials (needs)
          </div>
          <div className="value">{money(current.essential)}</div>
          <div className="small muted">{versus(current.essential, avgEssential, previous.length)}</div>
        </Link>
        <Link href={link({ group: "extra" })} className="card stat" style={{ color: "inherit" }}>
          <div className="label">
            <span className="dot" style={{ background: "var(--extra)" }} />
            Extras (wants)
          </div>
          <div className="value">{money(current.extra)}</div>
          <div className="small muted">{versus(current.extra, avgExtra, previous.length)}</div>
        </Link>
        <div className="card stat">
          <div className="label">Difference</div>
          <div className="value">{money(Math.abs(gap))}</div>
          <div className="small muted">
            {total === 0
              ? "No spending this month"
              : gap === 0
                ? "Same on needs and wants"
                : gap > 0
                  ? "more on extras than essentials"
                  : "more on essentials than extras"}
          </div>
        </div>
      </div>

      {total > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="split" role="img" aria-label={`${pct(current.essential, total)}% essentials, ${pct(current.extra, total)}% extras`}>
            {current.essential > 0 && (
              <span className="split-part essential" style={{ flexGrow: current.essential }} />
            )}
            {current.extra > 0 && <span className="split-part extra" style={{ flexGrow: current.extra }} />}
          </div>
          <div className="row small" style={{ justifyContent: "space-between", marginTop: 6 }}>
            <span>
              <strong>{pct(current.essential, total)}%</strong> essentials
            </span>
            <span className="muted">of {money(total)} spent</span>
            <span>
              <strong>{pct(current.extra, total)}%</strong> extras
            </span>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <span className="small muted">Last 12 months</span>
          <span className="row small muted" style={{ gap: 12 }}>
            <span><span className="dot" style={{ background: "var(--essential)" }} />Essentials</span>
            <span><span className="dot" style={{ background: "var(--extra)" }} />Extras</span>
          </span>
        </div>
        <div className="columns" role="list" aria-label="Essentials and extras by month">
          {trend.map((t) => (
            <Link
              key={t.month}
              href={link({ month: t.month })}
              className={`column${t.month === month ? " selected" : ""}`}
              role="listitem"
              aria-label={`${monthLabel(t.month)}: ${money(t.essential)} essentials, ${money(t.extra)} extras`}
            >
              <span className="tip">
                {monthLabel(t.month)}
                <br />
                Essentials <strong>{money(t.essential)}</strong>
                <br />
                Extras <strong>{money(t.extra)}</strong>
              </span>
              <span className="column-track">
                <span className="column-stack" style={{ height: `${((t.essential + t.extra) / trendMax) * 100}%` }}>
                  {t.extra > 0 && <span className="column-seg extra" style={{ flexGrow: t.extra }} />}
                  {t.essential > 0 && <span className="column-seg essential" style={{ flexGrow: t.essential }} />}
                </span>
              </span>
              <span className="column-label">{shortMonth(t.month)}</span>
            </Link>
          ))}
        </div>
        <details style={{ marginTop: 12 }}>
          <summary className="small muted">Show as a table</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Essentials</th>
                  <th className="num">Extras</th>
                  <th className="num">Extras share</th>
                </tr>
              </thead>
              <tbody>
                {[...trend].reverse().map((t) => (
                  <tr key={t.month}>
                    <td>{monthLabel(t.month)}</td>
                    <td className="num">{money(t.essential)}</td>
                    <td className="num">{money(t.extra)}</td>
                    <td className="num">{t.essential + t.extra > 0 ? `${pct(t.extra, t.essential + t.extra)}%` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <GroupCard month={month} title="Essentials" rows={byCategory.filter((r) => r.spend_group === "essential")} />
        <GroupCard month={month} title="Extras" rows={byCategory.filter((r) => r.spend_group === "extra")} />
      </div>

      <div className="row" style={{ marginTop: 24, justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>{GROUP_LABELS[group]} transactions</h2>
        <div className="segmented" role="group" aria-label="Show transactions for">
          {(["essential", "extra"] as const).map((g) => (
            <Link key={g} href={link({ group: g })} className={g === group ? "active" : ""} aria-current={g === group ? "true" : undefined}>
              {g === "essential" ? "Essentials" : "Extras"}
            </Link>
          ))}
        </div>
      </div>

      {merchants.length > 0 && (
        <p className="small muted">
          Top {group === "essential" ? "essential" : "extra"} merchants:{" "}
          {merchants.slice(0, 5).map((m, i) => (
            <span key={m.merchant}>
              {i > 0 && " · "}
              {m.merchant} <strong>{money(m.total)}</strong>
            </span>
          ))}
        </p>
      )}

      <div className="card table-wrap" style={{ marginTop: 8 }}>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Merchant</th>
              <th className="num">Amount</th>
              <th>Category · counts as</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((t) => (
              <tr key={t.transaction_id}>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>{t.date.slice(5)}</td>
                <td>
                  {t.merchant_name ?? t.name}
                  {t.pending ? <span className="pill" style={{ marginLeft: 6 }}>pending</span> : null}
                </td>
                <td className={`num ${t.amount < 0 ? "positive" : ""}`}>
                  {t.amount < 0 ? `+${money(-t.amount)}` : money(t.amount)}
                </td>
                <td>
                  <TransactionCategory
                    transactionId={t.transaction_id}
                    merchant={t.merchant_name ?? t.name}
                    categoryId={t.category_id}
                    source={t.category_source}
                    categories={categories}
                  />
                  <div style={{ marginTop: 4 }}>
                    <SpendGroupToggle transactionId={t.transaction_id} group={t.spend_group} source={t.group_source} />
                  </div>
                </td>
              </tr>
            ))}
            {transactions.length === 0 && (
              <tr>
                <td colSpan={4} className="muted small">
                  No {group === "essential" ? "essential" : "extra"} spending this month.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function versus(value: number, average: number | null, months: number) {
  if (average === null) return "No earlier months to compare";
  const diff = value - average;
  if (Math.abs(diff) < 0.5) return `Same as your ${months}-month average`;
  return `${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than your ${months}-month average`;
}

function GroupCard({ month, title, rows }: { month: string; title: string; rows: GroupCategoryTotal[] }) {
  const sum = rows.reduce((s, r) => s + r.total, 0);
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div className="card">
      <div className="row small" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <span className="muted">{title} by category</span>
        <strong>{money(sum)}</strong>
      </div>
      {rows.map((t) => (
        <div className="bar-row" key={`${t.id}-${t.spend_group}`}>
          <Link href={`/?month=${month}&category=${t.id}`} className="small">
            <span className="dot" style={{ background: t.color }} />
            {t.name}
          </Link>
          <div className="bar-track" title={`${t.name}: ${money(t.total)}`}>
            <div className="bar" style={{ width: `${(t.total / max) * 100}%`, background: t.color }} />
          </div>
          <div className="num small">{money(t.total)}</div>
        </div>
      ))}
      {rows.length === 0 && <p className="muted small">Nothing this month.</p>}
    </div>
  );
}
