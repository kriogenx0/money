"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { GROUP_LABELS, type SpendGroup } from "@/lib/categories";
import { api } from "./api";

type Props = {
  transactionId: string;
  group: SpendGroup;
  /** "manual" when you moved this transaction yourself, else it follows its category. */
  source: "manual" | "category";
};

/**
 * Shows whether a transaction counts as an essential or an extra, and moves just this transaction
 * to the other group on click. A moved transaction gets a "Reset" link back to its category's group.
 */
export default function SpendGroupToggle({ transactionId, group, source }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const other: SpendGroup = group === "essential" ? "extra" : "essential";

  async function set(spend_group: SpendGroup | null) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/transactions/${encodeURIComponent(transactionId)}`, "PATCH", { spend_group });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
      <button
        type="button"
        className={`group-chip ${group}`}
        disabled={busy}
        onClick={() => set(other)}
        title={`Counts as ${GROUP_LABELS[group].toLowerCase()}${source === "manual" ? " (set on this transaction)" : " (from its category)"}. Click to count it as ${GROUP_LABELS[other].toLowerCase()}.`}
        aria-label={`${GROUP_LABELS[group]}. Move to ${GROUP_LABELS[other].toLowerCase()}s`}
      >
        {GROUP_LABELS[group]}
        {source === "manual" ? " •" : ""}
      </button>
      {source === "manual" && (
        <button type="button" className="link small" disabled={busy} onClick={() => set(null)}>
          Reset
        </button>
      )}
      {error && <span className="small error">{error}</span>}
    </span>
  );
}
