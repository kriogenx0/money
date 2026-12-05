import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { normalizeIcon, recategorizeAll } from "@/lib/categories";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { name, color, icon, excluded } = (await req.json()) as {
    name?: string;
    color?: string;
    icon?: string;
    excluded?: boolean;
  };
  const newIcon = icon === undefined ? null : normalizeIcon(icon);
  if (icon !== undefined && !newIcon) {
    return NextResponse.json({ error: "Icon must be a single emoji" }, { status: 400 });
  }
  getDb()
    .prepare(
      `UPDATE categories SET name = coalesce(?, name), color = coalesce(?, color), icon = coalesce(?, icon),
         excluded = coalesce(?, excluded) WHERE id = ?`,
    )
    .run(name?.trim() || null, color || null, newIcon, excluded === undefined ? null : excluded ? 1 : 0, Number(id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const cat = db.prepare("SELECT name FROM categories WHERE id = ?").get(Number(id)) as { name: string } | undefined;
  if (cat?.name === "Uncategorized") {
    return NextResponse.json({ error: "Uncategorized can't be deleted" }, { status: 400 });
  }
  db.prepare("DELETE FROM categories WHERE id = ?").run(Number(id));
  recategorizeAll(db);
  return NextResponse.json({ ok: true });
}
