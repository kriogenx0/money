import { describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { groupByMerchant, type RecurringInput } from "../recurring";
import { groupsToReview, ReviewError, reviewRecurring } from "../recurring-review";

const tx = (id: string, date: string, amount: number, name: string): RecurringInput => ({
  transaction_id: id,
  date,
  amount,
  name,
  merchant_name: name,
  category_name: "Subscriptions",
});

const groups = groupByMerchant([
  tx("1", "2026-10-05", 15.49, "Netflix"),
  tx("2", "2026-11-05", 15.49, "Netflix"),
  tx("3", "2026-11-07", 5, "Starbucks"),
  tx("4", "2026-11-09", 5, "Starbucks"),
  tx("5", "2026-11-09", 40, "One-off Store"),
]);

function fakeClient(response: object) {
  const parse = vi.fn().mockReturnValue({ finalMessage: () => Promise.resolve(response) });
  return { client: { beta: { messages: { stream: parse } } } as unknown as Pick<Anthropic, "beta">, parse };
}

describe("groupsToReview", () => {
  it("skips merchants seen on one day only", () => {
    expect(groupsToReview(groups).map((g) => g.name)).toEqual(["Netflix", "Starbucks"]);
  });
});

describe("reviewRecurring", () => {
  it("maps Claude's answer to verdicts and ignores unknown keys", async () => {
    const { client, parse } = fakeClient({
      stop_reason: "end_turn",
      parsed_output: {
        merchants: [
          { key: "out:netflix", recurring: true, cadence: "monthly", kind: "subscription", name: "Netflix", note: "" },
          { key: "out:starbucks", recurring: false, cadence: "none", kind: "other", name: "Starbucks", note: "" },
          { key: "out:made up", recurring: true, cadence: "monthly", kind: "bill", name: "X", note: "" },
        ],
      },
    });
    const verdicts = await reviewRecurring(groups, client);
    expect([...verdicts.keys()]).toEqual(["out:netflix", "out:starbucks"]);
    expect(verdicts.get("out:netflix")).toEqual({ recurring: true, cadence: "monthly", kind: "subscription", name: "Netflix", note: null });
    expect(verdicts.get("out:starbucks")?.recurring).toBe(false);

    const req = parse.mock.calls[0][0];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.fallbacks).toBe("default");
    const sent = req.messages[0].content as string;
    expect(sent).toContain("Netflix");
    expect(sent).not.toContain("One-off Store");
  });

  it("reports a refusal", async () => {
    const { client } = fakeClient({ stop_reason: "refusal", parsed_output: null });
    await expect(reviewRecurring(groups, client)).rejects.toBeInstanceOf(ReviewError);
  });

  it("turns API errors into a readable message", async () => {
    const err = new Anthropic.AuthenticationError(401, undefined, "bad key", new Headers());
    const stream = vi.fn().mockReturnValue({ finalMessage: () => Promise.reject(err) });
    const client = { beta: { messages: { stream } } } as unknown as Pick<Anthropic, "beta">;
    await expect(reviewRecurring(groups, client)).rejects.toThrow(/API key/);
  });

  it("doesn't call Claude when there is nothing to review", async () => {
    const { client, parse } = fakeClient({});
    expect((await reviewRecurring([], client)).size).toBe(0);
    expect(parse).not.toHaveBeenCalled();
  });
});
