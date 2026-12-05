import Link from "next/link";
import TransactionCategory from "@/components/TransactionCategory";
import {
  categoryTotals,
  kindTotalsByMonth,
  listCategories,
  listMonths,
  listTransactions,
  topMerchants,
} from "@/lib/queries";
import { currentMonth, money, monthLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

type Search = { month?: string; category?: string };

const shortMonth = (m: string) => monthLabel(m).slice(0, 3);

export default async function DiscretionaryPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const months = listMonths();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : months[0] ?? currentMonth();
  const categoryId = sp.category ? Number(sp.category) : undefined;

  if (months.length === 0) {
    return (
      <>
        <h1>Discretionary</h1>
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
  const rows = categoryTotals(month).filter((t) => !t.excluded && t.kind === "discretionary" && t.total > 0);
  const trend = kindTotalsByMonth(month, 12);
  const current = trend[trend.length - 1];
  const discretionary = current.discretionary;
  const fixed = current.essential + current.bill;
  const total = discretionary + fixed;

  // Average over the previous months that had any spending, so months before your history don't drag it down.
  const previous = trend.slice(-4, -1).filter((t) => t.essential + t.bill + t.discretionary > 0);
  const average = previous.length ? previous.reduce((s, t) => s + t.discretionary, 0) / previous.length : null;
  const diff = average === null ? null : discretionary - average;

  const merchants = topMerchants(month, "discretionary");
  const transactions = listTransactions(month, categoryId, "discretionary");
  const selected = categories.find((c) => c.id === categoryId);
  const max = Math.max(1, ...rows.map((t) => t.total));
  const trendMax = Math.max(1, ...trend.map((t) => t.discretionary));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Discretionary · {monthLabel(month)}</h1>
        <form className="row">
          <select name="month" defaultValue={month} aria-label="Month">
            {months.map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
          <button type="submit">Show</button>
        </form>
      </div>
      <p className="muted small">
        Money spent outside your regular essentials and bills. Choose which categories count on the{" "}
        <Link href="/categories">Categories</Link> page.
      </p>

      <div className="stats">
        <div className="card stat">
          <div className="label">Discretionary</div>
          <div className="value">{money(discretionary)}</div>
          {diff !== null && (
            <div className="small muted">
              {money(Math.abs(diff))} {diff > 0 ? "more" : "less"} than your {previous.length}-month average
            </div>
          )}
        </div>
        <div className="card stat">
          <div className="label">Essentials &amp; bills</div>
          <div className="value">{money(fixed)}</div>
          <div className="small muted">
            {money(current.essential)} essentials · {money(current.bill)} bills
          </div>
        </div>
        <div className="card stat">
          <div className="label">Share of spending</div>
          <div className="value">{total > 0 ? `${Math.round((discretionary / total) * 100)}%` : "–"}</div>
          <div className="small muted">discretionary out of {money(total)}</div>
        </div>
      </div>

      <div className="card">
        <div className="small muted" style={{ marginBottom: 8 }}>Discretionary spending, last 12 months</div>
        <div className="columns" role="list" aria-label="Discretionary spending by month">
          {trend.map((t) => (
            <Link
              key={t.month}
              href={`/discretionary?month=${t.month}`}
              className={`column${t.month === month ? " selected" : ""}`}
              role="listitem"
              aria-label={`${monthLabel(t.month)}: ${money(t.discretionary)}`}
            >
              <span className="tip">
                {monthLabel(t.month)}
                <br />
                <strong>{money(t.discretionary)}</strong>
              </span>
              <span className="column-track">
                <span className="column-bar" style={{ height: `${(t.discretionary / trendMax) * 100}%` }} />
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
                  <th className="num">Bills</th>
                  <th className="num">Discretionary</th>
                </tr>
              </thead>
              <tbody>
                {[...trend].reverse().map((t) => (
                  <tr key={t.month}>
                    <td>{monthLabel(t.month)}</td>
                    <td className="num">{money(t.essential)}</td>
                    <td className="num">{money(t.bill)}</td>
                    <td className="num">{money(t.discretionary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 8 }}>By category</div>
          {rows.map((t) => (
            <div className="bar-row" key={t.id}>
              <Link href={`/discretionary?month=${month}&category=${t.id}`} className="small">
                <span className="dot" style={{ background: t.color }} />
                {t.name}
              </Link>
              <div className="bar-track" title={`${t.name}: ${money(t.total)}`}>
                <div className="bar" style={{ width: `${(t.total / max) * 100}%`, background: t.color }} />
              </div>
              <div className="num small">{money(t.total)}</div>
            </div>
          ))}
          {rows.length === 0 && <p className="muted small">No discretionary spending this month.</p>}
        </div>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 8 }}>Top merchants</div>
          <table>
            <tbody>
              {merchants.map((m) => (
                <tr key={m.merchant}>
                  <td>{m.merchant}</td>
                  <td className="small muted">{m.count}×</td>
                  <td className="num">{money(m.total)}</td>
                </tr>
              ))}
              {merchants.length === 0 && (
                <tr>
                  <td className="muted small">Nothing yet this month.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <h2>
        {selected ? (
          <>
            {selected.name} transactions{" "}
            <Link href={`/discretionary?month=${month}`} className="small">Show all</Link>
          </>
        ) : (
          "Discretionary transactions"
        )}
      </h2>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Merchant</th>
              <th className="hide-sm">Account</th>
              <th className="num">Amount</th>
              <th>Category</th>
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
                <td className="small muted hide-sm">
                  {t.account_name}
                  {t.account_mask ? ` ··${t.account_mask}` : ""}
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
                </td>
              </tr>
            ))}
            {transactions.length === 0 && (
              <tr>
                <td colSpan={5} className="muted small">No discretionary transactions this month.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
