import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { defaultKind, isSpendKind } from "@/lib/categories";

export async function POST(req: Request) {
  const { name, color, excluded, kind } = (await req.json()) as {
    name: string;
    color?: string;
    excluded?: boolean;
    kind?: string;
  };
  if (!name?.trim()) return NextResponse.json({ error: "name required" }, { status: 400 });
  if (kind !== undefined && !isSpendKind(kind)) {
    return NextResponse.json({ error: "kind must be essential, bill or discretionary" }, { status: 400 });
  }
  try {
    const res = getDb()
      .prepare("INSERT INTO categories (name, color, excluded, kind) VALUES (?, ?, ?, ?)")
      .run(name.trim(), color || "#8a8f98", excluded ? 1 : 0, kind ?? defaultKind(name.trim()));
    return NextResponse.json({ id: res.lastInsertRowid });
  } catch {
    return NextResponse.json({ error: "A category with that name exists" }, { status: 409 });
  }
}
