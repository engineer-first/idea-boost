import type { SharingReactionKind } from "@/contracts/sharing-reactions";
import type { SharingReactionDisplayProps } from "./sharing-reaction-display";

const SENDERS = [
  { name: "あなた", color: "yellow" },
  { name: "あおい", color: "blue" },
  { name: "はると", color: "pink" },
  { name: "ゆい", color: "green" },
  { name: "そら", color: "purple" },
  { name: "りん", color: "red" },
] as const;

export function buildReactionSenders(
  count: number,
  from = 0,
): SharingReactionDisplayProps["reactions"][number]["senders"] {
  return Array.from({ length: count }, (_, index) => {
    const order = (from + index) % SENDERS.length;
    return {
      userId: `99999999-9999-4999-8999-00000000000${order}`,
      ...SENDERS[order],
    };
  });
}

export function buildSharingReactionDisplayFixture(
  count = 1,
  kinds: readonly SharingReactionKind[] = ["like"],
): SharingReactionDisplayProps["reactions"] {
  return Array.from({ length: count }, (_, slot) => ({
    id: `preview-reaction-${slot}`,
    slot,
    count: 1,
    senders: buildReactionSenders(1, slot),
    kind: kinds[slot % kinds.length] ?? "like",
  }));
}
