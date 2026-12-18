import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "money-test-"));
process.env.DATA_DIR = dir;

const { loadDemoData } = await import("../demo");
const { categoryTotals, listAccounts, listMonths, listTransactions } = await import("../queries");

describe("account filter", () => {
  let month: string;
  beforeAll(() => {
    loadDemoData();
    month = listMonths()[0];
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("lists every account", () => {
    expect(listAccounts().map((a) => a.account_id).sort()).toEqual(["demo-checking", "demo-credit"]);
  });

  it("splits a month's transactions between accounts", () => {
    const all = listTransactions(month);
    const checking = listTransactions(month, { accountId: "demo-checking" });
    const credit = listTransactions(month, { accountId: "demo-credit" });
    expect(checking.length).toBeGreaterThan(0);
    expect(credit.length).toBeGreaterThan(0);
    expect(checking.every((t) => t.account_id === "demo-checking")).toBe(true);
    expect(checking.length + credit.length).toBe(all.length);
  });

  it("combines with the category filter", () => {
    const [first] = listTransactions(month, { accountId: "demo-credit" });
    const rows = listTransactions(month, { categoryId: first.category_id!, accountId: "demo-credit" });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((t) => t.account_id === "demo-credit" && t.category_id === first.category_id)).toBe(true);
  });

  it("scopes category totals to the account", () => {
    const count = (rows: { count: number }[]) => rows.reduce((s, r) => s + r.count, 0);
    expect(count(categoryTotals(month, "demo-checking"))).toBe(listTransactions(month, { accountId: "demo-checking" }).length);
    expect(count(categoryTotals(month, "demo-checking")) + count(categoryTotals(month, "demo-credit"))).toBe(
      count(categoryTotals(month)),
    );
  });

  it("returns nothing for an unknown account", () => {
    expect(listTransactions(month, { accountId: "nope" })).toEqual([]);
    expect(categoryTotals(month, "nope")).toEqual([]);
  });
});
