import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { normalizeIcon, suggestIcon } from "@/lib/categories";

export async function POST(req: Request) {
  const { name, color, icon, excluded } = (await req.json()) as {
    name: string;
    color?: string;
    icon?: string;
    excluded?: boolean;
  };
  if (!name?.trim()) return NextResponse.json({ error: "name required" }, { status: 400 });
  const chosenIcon = icon === undefined ? suggestIcon(name) : normalizeIcon(icon);
  if (!chosenIcon) return NextResponse.json({ error: "Icon must be a single emoji" }, { status: 400 });
  try {
    const res = getDb()
      .prepare("INSERT INTO categories (name, color, icon, excluded) VALUES (?, ?, ?, ?)")
      .run(name.trim(), color || "#8a8f98", chosenIcon, excluded ? 1 : 0);
    return NextResponse.json({ id: res.lastInsertRowid });
  } catch {
    return NextResponse.json({ error: "A category with that name exists" }, { status: 409 });
  }
}
