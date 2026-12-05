import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CADENCES, detectPattern, type MerchantGroup, type Verdict } from "./recurring";

export const REVIEW_MODEL = "claude-opus-5-5";

/** Keeps one request a sensible size; the busiest and most regular merchants go first. */
const MAX_GROUPS = 150;
const MAX_TX_PER_GROUP = 15;

const CADENCE_VALUES = [...CADENCES.map((c) => c.cadence), "none"] as const;

const ReviewSchema = z.object({
  merchants: z.array(
    z.object({
      key: z.string(),
      recurring: z.boolean(),
      cadence: z.enum(CADENCE_VALUES as unknown as [string, ...string[]]),
      kind: z.enum(["subscription", "bill", "income", "transfer", "other"]),
      name: z.string(),
      note: z.string(),
    }),
  ),
});

const SYSTEM = `You review a person's bank and credit card transactions to find the ones that recur on a schedule.

Recurring means a charge or deposit the person is committed to, which repeats on a schedule without a fresh decision each time: streaming and software subscriptions, memberships, rent, utilities, phone and internet, insurance, loan and card payments, paychecks, and scheduled transfers. Frequent habits are not recurring, even when regular: groceries, coffee, restaurants, rides, gas, and general shopping. An irregular merchant can still be a subscription if the amount is identical each time and the merchant sells subscriptions.

You get merchant groups, each with a key, recent dates and amounts, the person's category, and a hint when the dates already fit a schedule. Return exactly one entry for every key, copied exactly.

For each group:
- recurring: true or false.
- cadence: the schedule (weekly, biweekly, semimonthly, monthly, quarterly, yearly), or "none" when not recurring.
- kind: subscription, bill (rent, utilities, phone, insurance, loans, card payments), income, transfer, or other.
- name: a short, clean merchant name a person would recognize, such as "Netflix" or "PG&E".
- note: at most 12 words, only when useful, such as "Price went up from $15.49 to $17.99" or "Last charge was 3 months ago". Otherwise an empty string.`;

function describe(g: MerchantGroup) {
  const p = detectPattern(g);
  const recent = g.transactions.slice(-MAX_TX_PER_GROUP);
  return {
    key: g.key,
    name: g.name,
    category: g.category,
    direction: g.direction === "out" ? "money out" : "money in",
    count: g.transactions.length,
    schedule_hint: p ? `${p.cadence}, ${Math.round(p.regularity * 100)}% of gaps fit` : null,
    recent: recent.map((t) => `${t.date} $${t.amount.toFixed(2)}`),
  };
}

/** Groups worth asking about: seen on at least two days, pattern matches first. */
export function groupsToReview(groups: MerchantGroup[]) {
  return groups
    .filter((g) => new Set(g.transactions.map((t) => t.date)).size >= 2)
    .map((g) => ({ g, matched: detectPattern(g) ? 1 : 0 }))
    .sort((a, b) => b.matched - a.matched || b.g.transactions.length - a.g.transactions.length)
    .slice(0, MAX_GROUPS)
    .map((x) => x.g);
}

export class ReviewError extends Error {}

/**
 * Asks Claude which merchant groups are recurring. Sends merchant names, dates, amounts and
 * categories only: no account names or numbers.
 */
export async function reviewRecurring(
  groups: MerchantGroup[],
  client: Pick<Anthropic, "beta"> = new Anthropic(),
): Promise<Map<string, Verdict>> {
  const toReview = groupsToReview(groups);
  if (toReview.length === 0) return new Map();

  let response;
  try {
    // Streamed so a large max_tokens doesn't hit the SDK's non-streaming time limit.
    const stream = client.beta.messages.stream({
      model: REVIEW_MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(ReviewSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Today is ${new Date().toISOString().slice(0, 10)}. Merchant groups:\n\n${JSON.stringify(toReview.map(describe), null, 1)}`,
        },
      ],
    });
    response = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ReviewError("Claude rejected the API key. Check ANTHROPIC_API_KEY.");
    if (e instanceof Anthropic.RateLimitError) throw new ReviewError("Claude is rate limited right now. Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new ReviewError(`Claude request failed (${e.status ?? "network"}): ${e.message}`);
    throw e;
  }

  if (response.stop_reason === "refusal") throw new ReviewError("Claude declined to review these transactions.");
  if (response.stop_reason === "max_tokens") throw new ReviewError("Claude's answer was cut off. Try again.");
  const parsed = response.parsed_output;
  if (!parsed) throw new ReviewError("Claude's answer couldn't be read. Try again.");

  const sent = new Set(toReview.map((g) => g.key));
  const verdicts = new Map<string, Verdict>();
  for (const m of parsed.merchants) {
    if (!sent.has(m.key)) continue;
    const cadence = m.cadence === "none" ? null : (m.cadence as Verdict["cadence"]);
    verdicts.set(m.key, {
      recurring: m.recurring && cadence !== null,
      cadence,
      kind: m.kind,
      name: m.name.trim() || null,
      note: m.note.trim() || null,
    });
  }
  return verdicts;
}

export const claudeConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
