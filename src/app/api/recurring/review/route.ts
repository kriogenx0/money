import { NextResponse } from "next/server";
import { groupByMerchant } from "@/lib/recurring";
import { claudeConfigured, REVIEW_MODEL, ReviewError, reviewRecurring } from "@/lib/recurring-review";
import { clearRecurringVerdicts, recurringInputs, saveRecurringVerdicts } from "@/lib/queries";

/** Asks Claude which merchants are recurring and stores its verdicts. */
export async function POST() {
  if (!claudeConfigured()) {
    return NextResponse.json({ error: "Set ANTHROPIC_API_KEY on the server to review with Claude." }, { status: 400 });
  }
  try {
    const verdicts = await reviewRecurring(groupByMerchant(recurringInputs()));
    saveRecurringVerdicts(verdicts, REVIEW_MODEL);
    return NextResponse.json({ ok: true, reviewed: verdicts.size });
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: 502 });
    throw e;
  }
}

/** Forgets Claude's verdicts, going back to the pattern-only list. */
export async function DELETE() {
  clearRecurringVerdicts();
  return NextResponse.json({ ok: true });
}
