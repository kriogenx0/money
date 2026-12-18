import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { defaultGroup, isSpendGroup } from "@/lib/categories";

export async function POST(req: Request) {
  const { name, color, excluded, spend_group } = (await req.json()) as {
    name: string;
    color?: string;
    excluded?: boolean;
    spend_group?: string;
  };
  if (!name?.trim()) return NextResponse.json({ error: "name required" }, { status: 400 });
  if (spend_group !== undefined && !isSpendGroup(spend_group)) {
    return NextResponse.json({ error: "spend_group must be essential or extra" }, { status: 400 });
  }
  try {
    const res = getDb()
      .prepare("INSERT INTO categories (name, color, excluded, spend_group) VALUES (?, ?, ?, ?)")
      .run(name.trim(), color || "#8a8f98", excluded ? 1 : 0, spend_group ?? defaultGroup(name.trim()));
    return NextResponse.json({ id: res.lastInsertRowid });
  } catch {
    return NextResponse.json({ error: "A category with that name exists" }, { status: 409 });
  }
}
