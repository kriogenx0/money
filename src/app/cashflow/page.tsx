import Link from "next/link";
import { cashFlowByMonth, groupTotalsByMonth, incomeSources, listMonths } from "@/lib/queries";
import { currentMonth, money, monthLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const shortMonth = (m: string) => monthLabel(m).slice(0, 3);
const signed = (n: number) => (n < 0 ? `−${money(-n)}` : `+${money(n)}`);

export default async function CashFlowPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const months = listMonths();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : months[0] ?? currentMonth();

  if (months.length === 0) {
    return (
      <>
        <h1>Money in &amp; out</h1>
        <div className="card">
          <p>No transactions yet.</p>
          <p>
            <Link href="/accounts">Connect a bank or load sample data</Link> to get started.
          </p>
        </div>
      </>
    );
  }

  const flow = cashFlowByMonth(month, 12);
  const current = flow[flow.length - 1];
  const net = current.moneyIn - current.moneyOut;
  const groups = groupTotalsByMonth(month, 1)[0];
  const afterEssentials = current.moneyIn - groups.essential;
  const sources = incomeSources(month);
  const max = Math.max(1, ...flow.map((f) => Math.max(f.moneyIn, f.moneyOut)));
  const withData = flow.filter((f) => f.moneyIn + f.moneyOut > 0);
  const avgNet = withData.length ? withData.reduce((s, f) => s + f.moneyIn - f.moneyOut, 0) / withData.length : 0;

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Money in &amp; out · {monthLabel(month)}</h1>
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
        Money in is your Income category. Money out is all spending, less refunds. Transfers between your own accounts
        and credit card payments are neither, so nothing counts twice.
      </p>

      <div className="stats">
        <div className="card stat">
          <div className="label">Money in</div>
          <div className="value positive">{money(current.moneyIn)}</div>
        </div>
        <Link href={`/?month=${month}`} className="card stat" style={{ color: "inherit" }}>
          <div className="label">Money out</div>
          <div className="value">{money(current.moneyOut)}</div>
        </Link>
        <div className="card stat">
          <div className="label">{net >= 0 ? "Left over" : "Overspent"}</div>
          <div className={`value${net >= 0 ? " positive" : " error"}`}>{signed(net)}</div>
          <div className="small muted">
            {current.moneyIn > 0 ? `${Math.round((net / current.moneyIn) * 100)}% of income` : "No income recorded"}
          </div>
        </div>
        <Link href={`/essentials?month=${month}`} className="card stat" style={{ color: "inherit" }}>
          <div className="label">After essentials</div>
          <div className="value">{signed(afterEssentials)}</div>
          <div className="small muted">income minus needs; {money(groups.extra)} went to extras</div>
        </Link>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <span className="small muted">Last 12 months · average {signed(avgNet)} a month</span>
          <span className="row small muted" style={{ gap: 12 }}>
            <span><span className="dot" style={{ background: "var(--series-1)" }} />Money in</span>
            <span><span className="dot" style={{ background: "var(--series-2)" }} />Money out</span>
          </span>
        </div>
        <div className="columns" role="list" aria-label="Money in and out by month">
          {flow.map((f) => (
            <Link
              key={f.month}
              href={`/cashflow?month=${f.month}`}
              className={`column${f.month === month ? " selected" : ""}`}
              role="listitem"
              aria-label={`${monthLabel(f.month)}: ${money(f.moneyIn)} in, ${money(f.moneyOut)} out`}
            >
              <span className="tip">
                {monthLabel(f.month)}
                <br />
                In <strong>{money(f.moneyIn)}</strong> · Out <strong>{money(f.moneyOut)}</strong>
                <br />
                Net <strong>{signed(f.moneyIn - f.moneyOut)}</strong>
              </span>
              <span className="column-track">
                <span className="column-pair">
                  <span className="in" style={{ height: `${(f.moneyIn / max) * 100}%` }} />
                  <span className="out" style={{ height: `${(f.moneyOut / max) * 100}%` }} />
                </span>
              </span>
              <span className="column-label">{shortMonth(f.month)}</span>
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
                  <th className="num">In</th>
                  <th className="num">Out</th>
                  <th className="num">Net</th>
                </tr>
              </thead>
              <tbody>
                {[...flow].reverse().map((f) => (
                  <tr key={f.month}>
                    <td>{monthLabel(f.month)}</td>
                    <td className="num">{money(f.moneyIn)}</td>
                    <td className="num">{money(f.moneyOut)}</td>
                    <td className={`num${f.moneyIn - f.moneyOut >= 0 ? " positive" : " error"}`}>
                      {signed(f.moneyIn - f.moneyOut)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 8 }}>Where money came from</div>
          <table>
            <tbody>
              {sources.map((s) => (
                <tr key={s.source}>
                  <td>{s.source}</td>
                  <td className="small muted">{s.count}×</td>
                  <td className="num positive">{money(s.total)}</td>
                </tr>
              ))}
              {sources.length === 0 && (
                <tr>
                  <td className="muted small">No income this month.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 8 }}>Where money went</div>
          <table>
            <tbody>
              <tr>
                <td><span className="dot" style={{ background: "var(--essential)" }} />Essentials</td>
                <td className="num">{money(groups.essential)}</td>
              </tr>
              <tr>
                <td><span className="dot" style={{ background: "var(--extra)" }} />Extras</td>
                <td className="num">{money(groups.extra)}</td>
              </tr>
            </tbody>
          </table>
          <p className="small" style={{ marginBottom: 0 }}>
            <Link href={`/essentials?month=${month}`}>Compare needs and wants</Link> ·{" "}
            <Link href="/recurring">See recurring bills and subscriptions</Link>
          </p>
        </div>
      </div>
    </>
  );
}
