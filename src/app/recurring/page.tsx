import Link from "next/link";
import ActionButton from "@/components/ActionButton";
import { buildRecurring, cadenceLabel, groupByMerchant, type RecurringItem } from "@/lib/recurring";
import { claudeConfigured } from "@/lib/recurring-review";
import { recurringInputs, recurringVerdicts } from "@/lib/queries";
import { dateLabel, money } from "@/lib/format";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  subscription: "Subscription",
  bill: "Bill",
  income: "Income",
  transfer: "Transfer",
};

function RecurringTable({ items, showNext = true }: { items: RecurringItem[]; showNext?: boolean }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Schedule</th>
            <th className="num">Amount</th>
            <th className="hide-sm">{showNext ? "Next" : "Last seen"}</th>
            <th className="num hide-sm">Per month</th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.key}>
              <td>
                <div className="row" style={{ gap: 6 }}>
                  <strong>{r.name}</strong>
                  {r.kind && KIND_LABEL[r.kind] && <span className="pill">{KIND_LABEL[r.kind]}</span>}
                  {r.source === "pattern" && (
                    <span className="pill" title="Found from the dates alone; not reviewed by Claude">
                      Pattern
                    </span>
                  )}
                </div>
                <div className="small muted">
                  {[r.category, `${r.count} times`, r.note].filter(Boolean).join(" · ")}
                </div>
              </td>
              <td className="small">{cadenceLabel(r.cadence)}</td>
              <td className={`num${r.direction === "in" ? " positive" : ""}`}>
                {r.amountVaries && <span className="muted" title={`Last: ${money(r.lastAmount)}`}>~</span>}
                {money(r.typicalAmount)}
              </td>
              <td className="small hide-sm">{dateLabel(showNext ? r.nextDate : r.lastDate)}</td>
              <td className="num small muted hide-sm" title={r.excluded ? "Not counted in the total" : undefined}>
                {r.excluded ? <s>{money(r.monthlyAmount)}</s> : money(r.monthlyAmount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RecurringPage() {
  const inputs = recurringInputs();
  const { verdicts, reviewedAt, model } = recurringVerdicts();
  const items = buildRecurring(groupByMerchant(inputs), verdicts, new Date().toISOString().slice(0, 10));
  const active = items.filter((r) => !r.stale);
  const out = active.filter((r) => r.direction === "out");
  const income = active.filter((r) => r.direction === "in");
  const stale = items.filter((r) => r.stale);
  const perMonth = (xs: RecurringItem[]) => xs.filter((r) => !r.excluded).reduce((s, r) => s + r.monthlyAmount, 0);
  const canReview = claudeConfigured();

  return (
    <>
      <h1>Recurring</h1>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="small">
            {reviewedAt ? (
              <>
                Reviewed by Claude on {dateLabel(reviewedAt.slice(0, 10))}
                <span className="muted"> ({model})</span>. Merchants added since then show as &ldquo;Pattern&rdquo;.
              </>
            ) : (
              <>
                Found from regular dates alone. Ask Claude to confirm which are real subscriptions and bills, and
                to name them.
              </>
            )}
          </div>
          {canReview ? (
            <div className="row">
              <ActionButton
                url="/api/recurring/review"
                label={reviewedAt ? "Review again with Claude" : "Review with Claude"}
                className="primary"
              />
              {reviewedAt && (
                <ActionButton
                  url="/api/recurring/review"
                  method="DELETE"
                  label="Clear review"
                  className="link small"
                  confirm="Forget Claude's review and go back to the pattern-only list?"
                />
              )}
            </div>
          ) : (
            <span className="small muted">Set ANTHROPIC_API_KEY on the server to review with Claude.</span>
          )}
        </div>
        {canReview && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            Sends merchant names, dates, amounts, and categories to Claude. No account names or numbers.
          </p>
        )}
      </div>

      {inputs.length === 0 ? (
        <div className="card">
          <p>No transactions yet.</p>
          <p>
            <Link href="/accounts">Connect a bank or load sample data</Link> to get started.
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <p className="muted">
            Nothing recurring found yet. A monthly charge shows up here after it has posted twice.
          </p>
        </div>
      ) : (
        <>
          <div className="stats">
            <div className="card stat">
              <div className="label">Recurring out, per month</div>
              <div className="value">{money(perMonth(out))}</div>
            </div>
            <div className="card stat">
              <div className="label">Recurring in, per month</div>
              <div className="value positive">{money(perMonth(income))}</div>
            </div>
            <div className="card stat">
              <div className="label">Active</div>
              <div className="value">{active.length}</div>
            </div>
          </div>

          <h2>Money out</h2>
          <p className="small muted">
            Transfers and card payments are listed but left out of the total, so card charges don&rsquo;t count twice.
          </p>
          <div className="card">
            {out.length ? <RecurringTable items={out} /> : <p className="muted small">None found.</p>}
          </div>

          {income.length > 0 && (
            <>
              <h2>Money in</h2>
              <div className="card">
                <RecurringTable items={income} />
              </div>
            </>
          )}

          {stale.length > 0 && (
            <>
              <h2>Not seen lately</h2>
              <p className="small muted">Missed at least one expected date. Possibly cancelled.</p>
              <div className="card">
                <RecurringTable items={stale} showNext={false} />
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
