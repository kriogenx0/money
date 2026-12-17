import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "money-groups-"));
process.env.DATA_DIR = dir;

const { loadDemoData } = await import("../demo");
const { getDb } = await import("../db");
const q = await import("../queries");

describe("essentials vs extras", () => {
  let month: string;
  beforeAll(() => {
    loadDemoData();
    month = q.listMonths()[0];
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const spendingTotal = () =>
    q.categoryTotals(month).filter((t) => !t.excluded).reduce((s, t) => s + t.total, 0);

  it("splits all of a month's spending between the two groups", () => {
    const [g] = q.groupTotalsByMonth(month, 1);
    expect(g.essential).toBeGreaterThan(0);
    expect(g.extra).toBeGreaterThan(0);
    expect(g.essential + g.extra).toBeCloseTo(spendingTotal(), 2);
  });

  it("returns one row per month, oldest first, with empty months as zero", () => {
    const rows = q.groupTotalsByMonth(month, 12);
    expect(rows).toHaveLength(12);
    expect(rows[11].month).toBe(month);
    expect(rows[0].month < rows[11].month).toBe(true);
    expect(q.groupTotalsByMonth("1999-01", 1)).toEqual([{ month: "1999-01", essential: 0, extra: 0 }]);
  });

  it("follows the category's group until a transaction is moved", () => {
    const essentials = q.listTransactions(month, { group: "essential" });
    const extras = q.listTransactions(month, { group: "extra" });
    expect(essentials.every((t) => t.spend_group === "essential" && t.group_source === "category")).toBe(true);
    expect(extras.every((t) => t.spend_group === "extra")).toBe(true);

    const moved = extras.find((t) => t.amount > 0)!;
    const [before] = q.groupTotalsByMonth(month, 1);
    getDb().prepare("UPDATE transactions SET user_spend_group = 'essential' WHERE transaction_id = ?").run(moved.transaction_id);
    const [after] = q.groupTotalsByMonth(month, 1);
    expect(after.essential).toBeCloseTo(before.essential + moved.amount, 2);
    expect(after.extra).toBeCloseTo(before.extra - moved.amount, 2);
    const row = q.listTransactions(month, { group: "essential" }).find((t) => t.transaction_id === moved.transaction_id)!;
    expect(row.group_source).toBe("manual");
    expect(q.groupCategoryTotals(month).some((r) => r.spend_group === "essential" && r.id === moved.category_id)).toBe(true);
    expect(q.topMerchants(month, "essential").length).toBeGreaterThan(0);

    getDb().prepare("UPDATE transactions SET user_spend_group = NULL WHERE transaction_id = ?").run(moved.transaction_id);
    expect(q.groupTotalsByMonth(month, 1)[0]).toEqual(before);
  });

  it("moves a whole category when its group changes", () => {
    const groceries = q.listCategories().find((c) => c.name === "Groceries")!;
    expect(groceries.spend_group).toBe("essential");
    const [before] = q.groupTotalsByMonth(month, 1);
    getDb().prepare("UPDATE categories SET spend_group = 'extra' WHERE id = ?").run(groceries.id);
    const [after] = q.groupTotalsByMonth(month, 1);
    expect(after.extra).toBeGreaterThan(before.extra);
    expect(after.essential + after.extra).toBeCloseTo(before.essential + before.extra, 2);
    getDb().prepare("UPDATE categories SET spend_group = 'essential' WHERE id = ?").run(groceries.id);
  });

  it("rejects an unknown group in the database", () => {
    expect(() => getDb().prepare("UPDATE transactions SET user_spend_group = 'bill'").run()).toThrow();
  });
});

describe("money in and out", () => {
  let month: string;
  beforeAll(() => {
    month = q.listMonths()[0];
  });

  it("counts income as money in and spending as money out, leaving transfers out", () => {
    const [f] = q.cashFlowByMonth(month, 1);
    const totals = q.categoryTotals(month);
    const income = -(totals.find((t) => t.name === "Income")?.total ?? 0);
    const spending = totals.filter((t) => !t.excluded).reduce((s, t) => s + t.total, 0);
    expect(f.moneyIn).toBeCloseTo(income, 2);
    expect(f.moneyOut).toBeCloseTo(spending, 2);
    expect(q.incomeSources(month).reduce((s, r) => s + r.total, 0)).toBeCloseTo(income, 2);
  });

  it("fills months with no transactions with zeros", () => {
    expect(q.cashFlowByMonth("1999-01", 1)).toEqual([{ month: "1999-01", moneyIn: 0, moneyOut: 0 }]);
  });
});
