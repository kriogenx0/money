import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isSpendGroup } from "@/lib/categories";

/**
 * Sets (or clears, with null) your own choices for one transaction: its category (category_id)
 * and/or whether it counts as an essential or an extra (spend_group).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json()) as { category_id?: number | null; spend_group?: string | null };
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if ("category_id" in body) {
    if (body.category_id !== null && !Number.isInteger(body.category_id)) {
      return NextResponse.json({ error: "category_id must be a number or null" }, { status: 400 });
    }
    sets.push("user_category_id = ?");
    values.push(body.category_id ?? null);
  }
  if ("spend_group" in body) {
    if (body.spend_group !== null && !isSpendGroup(body.spend_group)) {
      return NextResponse.json({ error: "spend_group must be essential, extra or null" }, { status: 400 });
    }
    sets.push("user_spend_group = ?");
    values.push(body.spend_group ?? null);
  }
  if (sets.length === 0) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  const res = getDb()
    .prepare(`UPDATE transactions SET ${sets.join(", ")} WHERE transaction_id = ?`)
    .run(...values, id);
  if (res.changes === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
