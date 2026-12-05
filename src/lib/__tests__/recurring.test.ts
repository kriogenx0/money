import { describe, expect, it } from "vitest";
import { buildRecurring, detectPattern, groupByMerchant, merchantKey, type RecurringInput, type Verdict } from "../recurring";

let n = 0;
const tx = (date: string, amount: number, name: string, merchant_name: string | null = null): RecurringInput => ({
  transaction_id: `t${n++}`,
  date,
  amount,
  name,
  merchant_name,
  category_name: null,
});

const monthly = (name: string, amount: number, months: string[], day = "05") =>
  months.map((m) => tx(`${m}-${day}`, amount, name));

const group = (txs: RecurringInput[]) => {
  const groups = groupByMerchant(txs);
  expect(groups).toHaveLength(1);
  return groups[0];
};

describe("merchantKey", () => {
  it("ignores reference numbers and punctuation", () => {
    expect(merchantKey({ name: "NETFLIX.COM 866-579-7172 CA #4821", merchant_name: null })).toBe(
      merchantKey({ name: "Netflix.com", merchant_name: null }),
    );
  });
  it("prefers Plaid's merchant name", () => {
    expect(merchantKey({ name: "SQ *BLUE BOTTLE 1234", merchant_name: "Blue Bottle" })).toBe("blue bottle");
  });
});

describe("detectPattern", () => {
  it("finds a monthly charge", () => {
    expect(detectPattern(group(monthly("Netflix", 15.49, ["2026-08", "2026-09", "2026-10", "2026-11"]))))
      .toMatchObject({ cadence: "monthly", regularity: 1 });
  });

  it("finds a monthly charge seen only twice", () => {
    expect(detectPattern(group(monthly("Spotify", 11.99, ["2026-10", "2026-11"]))))?.toMatchObject({ cadence: "monthly" });
  });

  it("tells twice-a-month pay from every two weeks", () => {
    const semi = ["2026-09-01", "2026-09-15", "2026-10-01", "2026-10-15", "2026-11-01"].map((d) => tx(d, -3800, "Payroll"));
    expect(detectPattern(group(semi))?.cadence).toBe("semimonthly");
    const bi = ["2026-09-04", "2026-09-18", "2026-10-02", "2026-10-16", "2026-10-30"].map((d) => tx(d, -3800, "Payroll"));
    expect(detectPattern(group(bi))?.cadence).toBe("biweekly");
  });

  it("finds a yearly charge", () => {
    expect(detectPattern(group([tx("2025-03-02", 99, "Costco Membership"), tx("2026-03-01", 99, "Costco Membership")]))?.cadence)
      .toBe("yearly");
  });

  it("ignores irregular habits", () => {
    const coffee = ["01", "02", "04", "05", "09", "10", "11", "15", "19", "22", "23", "29"].map((d) => tx(`2026-11-${d}`, 5, "Starbucks"));
    expect(detectPattern(group(coffee))).toBeNull();
    const groceries = ["2026-10-01", "2026-10-03", "2026-10-14", "2026-10-20", "2026-10-31", "2026-11-02"].map((d) =>
      tx(d, 80, "Whole Foods"),
    );
    expect(detectPattern(group(groceries))).toBeNull();
  });

  it("counts several charges on one day once", () => {
    const txs = [...monthly("Apple", 2.99, ["2026-09", "2026-10", "2026-11"]), tx("2026-11-05", 0.99, "Apple")];
    expect(detectPattern(group(txs))?.cadence).toBe("monthly");
  });
});

describe("buildRecurring", () => {
  const txs = [
    ...monthly("Netflix", 15.49, ["2026-09", "2026-10", "2026-11"]),
    ...monthly("Gym", 50, ["2026-05", "2026-06", "2026-07"]),
    ...["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"].map((d) => tx(d, 120, "Farmers Market")),
    tx("2026-09-20", 9.99, "iCloud"),
    tx("2026-11-20", 9.99, "iCloud"),
    tx("2026-11-10", -20, "Netflix"), // a refund doesn't join the subscription
  ];
  const groups = groupByMerchant(txs);

  it("uses the pattern pass without a review", () => {
    const items = buildRecurring(groups, new Map(), "2026-12-05");
    const byName = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(byName.Netflix).toMatchObject({ cadence: "monthly", source: "pattern", stale: false, count: 3, nextDate: "2026-12-05" });
    expect(byName.Gym.stale).toBe(true);
    expect(byName["Farmers Market"].cadence).toBe("weekly");
    expect(byName.iCloud).toBeUndefined(); // two months apart fits nothing
  });

  it("lets Claude's verdict drop or add a merchant", () => {
    const key = (name: string) => groups.find((g) => g.name === name && g.direction === "out")!.key;
    const verdicts = new Map<string, Verdict>([
      [key("Farmers Market"), { recurring: false, cadence: null, kind: "other", name: null, note: null }],
      [key("iCloud"), { recurring: true, cadence: "monthly", kind: "subscription", name: "iCloud+", note: "Missed a month" }],
      [key("Netflix"), { recurring: true, cadence: "monthly", kind: "subscription", name: "Netflix", note: null }],
    ]);
    const items = buildRecurring(groups, verdicts, "2026-12-05");
    const names = items.map((i) => i.name);
    expect(names).not.toContain("Farmers Market");
    expect(items.find((i) => i.name === "iCloud+")).toMatchObject({ source: "claude", kind: "subscription", nextDate: "2026-12-20" });
    expect(items.find((i) => i.name === "Gym")?.source).toBe("pattern");
  });

  it("leaves transfers out of totals", () => {
    const card = monthly("Card Payment", 900, ["2026-10", "2026-11"]).map((t) => ({ ...t, category_excluded: 1 }));
    const [item] = buildRecurring(groupByMerchant(card), new Map(), "2026-12-05");
    expect(item.excluded).toBe(true);
  });

  it("works out a monthly amount and flags varying amounts", () => {
    const items = buildRecurring(
      groupByMerchant([tx("2026-10-12", 80, "PG&E"), tx("2026-11-12", 120, "PG&E"), tx("2026-12-01", 7, "Weekly")]),
      new Map(),
      "2026-12-05",
    );
    expect(items[0]).toMatchObject({ name: "PG&E", typicalAmount: 100, amountVaries: true, lastAmount: 120 });
    expect(items[0].monthlyAmount).toBeCloseTo(100, 0);
  });
});
