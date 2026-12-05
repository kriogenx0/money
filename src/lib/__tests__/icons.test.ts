import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, FALLBACK_ICON, ICON_CHOICES, normalizeIcon, suggestIcon } from "../categories";

describe("category icons", () => {
  it("gives every default category its own icon", () => {
    const icons = DEFAULT_CATEGORIES.map((c) => c.icon);
    expect(new Set(icons).size).toBe(icons.length);
    for (const icon of icons) expect(normalizeIcon(icon)).toBe(icon);
  });

  it("offers only valid, unique icons in the picker", () => {
    expect(new Set(ICON_CHOICES).size).toBe(ICON_CHOICES.length);
    for (const icon of ICON_CHOICES) expect(normalizeIcon(icon)).toBe(icon);
  });

  it("suggests the default icon for default names, case-insensitively", () => {
    expect(suggestIcon("dining & drinks")).toBe("🍔");
    expect(suggestIcon("Credit Card Payments")).toBe("💳");
  });

  it("guesses icons for custom categories from keywords", () => {
    expect(suggestIcon("Coffee")).toBe("☕");
    expect(suggestIcon("Pet supplies")).toBe("🐾");
    expect(suggestIcon("Pet food")).toBe("🐾");
    expect(suggestIcon("Car insurance")).toBe("🚗");
    expect(suggestIcon("Gym membership")).toBe("🏋️");
    expect(suggestIcon("Kids")).toBe("👶");
  });

  it("does not match keywords inside other words", () => {
    expect(suggestIcon("Parenting")).not.toBe("🏠");
    expect(suggestIcon("Carpet")).not.toBe("🐾");
    expect(suggestIcon("Refunds")).toBe(FALLBACK_ICON);
  });

  it("accepts single emoji and rejects text or multiple symbols", () => {
    expect(normalizeIcon(" 🐶 ")).toBe("🐶");
    expect(normalizeIcon("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(normalizeIcon("a")).toBeNull();
    expect(normalizeIcon("7")).toBeNull();
    expect(normalizeIcon("🐶🐱")).toBeNull();
    expect(normalizeIcon("")).toBeNull();
    expect(normalizeIcon(42)).toBeNull();
    expect(normalizeIcon("<script>")).toBeNull();
  });
});
