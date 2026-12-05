import type { CSSProperties } from "react";

/** A category's emoji in a small circle tinted with the category's color. Decorative: the name is always shown next to it. */
export default function CategoryIcon({ icon, color }: { icon: string; color: string }) {
  return (
    <span className="cat-icon" style={{ "--cat": color } as CSSProperties} aria-hidden="true">
      {icon}
    </span>
  );
}
