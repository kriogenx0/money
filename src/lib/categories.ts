import type Database from "better-sqlite3";

export type DefaultCategory = { name: string; color: string; icon: string; excluded?: boolean };

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { name: "Groceries", color: "#2f9e44", icon: "🛒" },
  { name: "Dining & Drinks", color: "#e8590c", icon: "🍔" },
  { name: "Shopping", color: "#ae3ec9", icon: "🛍️" },
  { name: "Transportation", color: "#1c7ed6", icon: "🚗" },
  { name: "Travel", color: "#0c8599", icon: "✈️" },
  { name: "Rent & Utilities", color: "#5f3dc4", icon: "🏠" },
  { name: "Home", color: "#a07a3c", icon: "🛠️" },
  { name: "Health", color: "#e03131", icon: "🩺" },
  { name: "Personal Care", color: "#d6336c", icon: "💇" },
  { name: "Entertainment", color: "#f08c00", icon: "🎟️" },
  { name: "Subscriptions", color: "#7048e8", icon: "🔁" },
  { name: "Services", color: "#495057", icon: "🧰" },
  { name: "Fees", color: "#868e96", icon: "🧾" },
  { name: "Loan Payments", color: "#364fc7", icon: "🏦" },
  { name: "Taxes & Donations", color: "#5c940d", icon: "🏛️" },
  { name: "Uncategorized", color: "#adb5bd", icon: "❔" },
  { name: "Income", color: "#37b24d", icon: "💰", excluded: true },
  { name: "Transfers", color: "#ced4da", icon: "🔄", excluded: true },
  { name: "Credit Card Payments", color: "#ced4da", icon: "💳", excluded: true },
];

/** Icon for a category that matches nothing more specific. */
export const FALLBACK_ICON = "🏷️";

/** Icons offered in the category editor: the defaults first, then common extras. */
export const ICON_CHOICES: string[] = [
  ...new Set([
    ...DEFAULT_CATEGORIES.map((c) => c.icon),
    "☕", "🍺", "⛽", "🅿️", "🚆", "🏨", "💡", "📱", "💻", "🌐", "🛡️", "💊", "🏋️", "🐾", "👶", "🧸",
    "🎓", "📚", "🎁", "🎮", "🎬", "🎵", "⚽", "👕", "💄", "🧹", "🌱", "🔧", "📦", "🏥", "💼", "📈",
    "💸", "🪙", "❤️", "⭐", FALLBACK_ICON,
  ]),
];

/** Keyword → icon guesses for new categories, checked in order against the lowercased name. */
const ICON_KEYWORDS: [RegExp, string][] = [
  // Specific subjects first, so "Pet food" is a pet expense rather than dining.
  [/\bpets?\b|dog|\bcats?\b|\bvet\b/, "🐾"],
  [/coffee|cafe/, "☕"],
  [/\bbars?\b|beer|alcohol|wine/, "🍺"],
  [/grocer|supermarket/, "🛒"],
  [/food|dining|restaurant|takeout|lunch|dinner/, "🍔"],
  [/\bgas\b|fuel/, "⛽"],
  [/parking/, "🅿️"],
  [/train|transit|subway|\bbus\b|commute/, "🚆"],
  [/\bcars?\b|\bauto|uber|lyft|taxi|transport/, "🚗"],
  [/hotel|lodging/, "🏨"],
  [/travel|flight|vacation|trip/, "✈️"],
  [/\brent|mortgage|housing/, "🏠"],
  [/electric|utilit|power|water/, "💡"],
  [/phone|mobile|cell/, "📱"],
  [/internet|wifi/, "🌐"],
  [/software|tech|computer/, "💻"],
  [/insurance/, "🛡️"],
  [/pharma|medic|prescription/, "💊"],
  [/doctor|health|dental|hospital/, "🩺"],
  [/gym|fitness|sport/, "🏋️"],
  [/baby|child|kid/, "👶"],
  [/\btoys?\b/, "🧸"],
  [/school|tuition|education|college/, "🎓"],
  [/book/, "📚"],
  [/gift|present/, "🎁"],
  [/game/, "🎮"],
  [/movie|film|cinema/, "🎬"],
  [/music|concert/, "🎵"],
  [/cloth|apparel|fashion/, "👕"],
  [/beauty|makeup|cosmetic/, "💄"],
  [/hair|salon|\bspa\b|personal care/, "💇"],
  [/clean/, "🧹"],
  [/garden|plant/, "🌱"],
  [/repair|maintenance/, "🔧"],
  [/home|furniture|household/, "🛠️"],
  [/subscription|membership/, "🔁"],
  [/shop|amazon|store/, "🛍️"],
  [/\bfees?\b|charge/, "🧾"],
  [/loan|debt/, "🏦"],
  [/tax|donat|charit/, "🏛️"],
  [/invest|stock|saving/, "📈"],
  [/business|work|office/, "💼"],
  [/salary|paycheck|income|bonus/, "💰"],
  [/transfer/, "🔄"],
  [/credit card/, "💳"],
  [/\bcash\b|\batm\b/, "💸"],
  [/entertain|\bfun\b|hobby/, "🎟️"],
];

/** Picks a starting icon for a category from its name; the user can change it afterwards. */
export function suggestIcon(name: string): string {
  const lower = name.toLowerCase();
  const known = DEFAULT_CATEGORIES.find((c) => c.name.toLowerCase() === lower.trim());
  if (known) return known.icon;
  return ICON_KEYWORDS.find(([re]) => re.test(lower))?.[1] ?? FALLBACK_ICON;
}

/** Accepts a single emoji or symbol (one grapheme, no letters, digits or spaces); returns null otherwise. */
export function normalizeIcon(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const icon = value.trim();
  if (!icon || icon.length > 16 || /[\p{L}\p{N}\s]/u.test(icon)) return null;
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(icon)];
  return graphemes.length === 1 ? icon : null;
}

/** Plaid personal_finance_category.detailed values that get their own category. */
const DETAILED_MAP: Record<string, string> = {
  FOOD_AND_DRINK_GROCERIES: "Groceries",
  // Paying the card from checking would otherwise double count every card purchase.
  LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: "Credit Card Payments",
  GENERAL_SERVICES_INSURANCE: "Services",
  ENTERTAINMENT_TV_AND_MOVIES: "Subscriptions",
  ENTERTAINMENT_MUSIC_AND_AUDIO: "Subscriptions",
};

/** Plaid personal_finance_category.primary values mapped to app categories. */
const PRIMARY_MAP: Record<string, string> = {
  INCOME: "Income",
  TRANSFER_IN: "Transfers",
  TRANSFER_OUT: "Transfers",
  LOAN_PAYMENTS: "Loan Payments",
  BANK_FEES: "Fees",
  ENTERTAINMENT: "Entertainment",
  FOOD_AND_DRINK: "Dining & Drinks",
  GENERAL_MERCHANDISE: "Shopping",
  HOME_IMPROVEMENT: "Home",
  MEDICAL: "Health",
  PERSONAL_CARE: "Personal Care",
  GENERAL_SERVICES: "Services",
  GOVERNMENT_AND_NON_PROFIT: "Taxes & Donations",
  TRANSPORTATION: "Transportation",
  TRAVEL: "Travel",
  RENT_AND_UTILITIES: "Rent & Utilities",
  OTHER: "Uncategorized",
};

export type Rule = { id: number; pattern: string; category_id: number };

export type CategorizeInput = {
  name: string;
  merchant_name: string | null;
  plaid_primary: string | null;
  plaid_detailed: string | null;
};

export type CategoryLookup = {
  rules: Rule[];
  idByName: Map<string, number>;
};

export function loadLookup(db: Database.Database): CategoryLookup {
  const rules = db
    .prepare("SELECT id, pattern, category_id FROM rules ORDER BY id DESC")
    .all() as Rule[];
  const cats = db.prepare("SELECT id, name FROM categories").all() as { id: number; name: string }[];
  return { rules, idByName: new Map(cats.map((c) => [c.name, c.id])) };
}

/**
 * Picks a category for a transaction. Order: your merchant rules (newest first),
 * then Plaid's detailed category, then Plaid's primary category, then Uncategorized.
 * Manual per-transaction choices are stored separately and always win over this.
 */
export function categorize(
  t: CategorizeInput,
  lookup: CategoryLookup,
): { categoryId: number | null; source: "rule" | "plaid" | "default" } {
  const haystack = `${t.merchant_name ?? ""} ${t.name}`.toLowerCase();
  for (const rule of lookup.rules) {
    if (rule.pattern && haystack.includes(rule.pattern.toLowerCase())) {
      return { categoryId: rule.category_id, source: "rule" };
    }
  }
  const byDetailed = t.plaid_detailed ? DETAILED_MAP[t.plaid_detailed] : undefined;
  const byPrimary = t.plaid_primary ? PRIMARY_MAP[t.plaid_primary] : undefined;
  const name = byDetailed ?? byPrimary;
  if (name && lookup.idByName.has(name)) {
    return { categoryId: lookup.idByName.get(name)!, source: "plaid" };
  }
  return { categoryId: lookup.idByName.get("Uncategorized") ?? null, source: "default" };
}

/** Re-applies rules and Plaid mapping to every transaction (manual choices are untouched). */
export function recategorizeAll(db: Database.Database) {
  const lookup = loadLookup(db);
  const rows = db
    .prepare("SELECT transaction_id, name, merchant_name, plaid_primary, plaid_detailed FROM transactions")
    .all() as (CategorizeInput & { transaction_id: string })[];
  const update = db.prepare(
    "UPDATE transactions SET auto_category_id = ?, auto_source = ? WHERE transaction_id = ?",
  );
  db.transaction(() => {
    for (const r of rows) {
      const { categoryId, source } = categorize(r, lookup);
      update.run(categoryId, source, r.transaction_id);
    }
  })();
}
