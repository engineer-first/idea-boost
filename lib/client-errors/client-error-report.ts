import type { ClientErrorReport } from "@/contracts/client-error";

// ブラウザで起きた例外を、自分たちの API へ知らせる形にする。
// 例外の文は送らない（付箋の本文や名前が入りうる）。種類と、JS の中の位置だけを送る。
// 全画面の JS に入るので、zod につながる import を足さない（型だけを読む）。

type Kind = ClientErrorReport["kind"];
type Where = { origin: string; pathname: string };

const NAMES: readonly ClientErrorReport["name"][] = [
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "ChunkLoadError",
  "DOMException",
];

/** ブラウザごとに違う決まり文句を、種類に直す */
const CODES: readonly (readonly [RegExp, ClientErrorReport["code"]])[] = [
  [
    /^Cannot (read|set) propert|^(undefined|null) is not an object/,
    "read-of-nullish",
  ],
  [/is not a (function|constructor)|is not iterable/, "not-a-function"],
  [/is not defined|^Can't find variable/, "not-defined"],
  [/call stack|too much recursion/, "stack-overflow"],
  [/chunk|dynamically imported module|Importing a module script/, "chunk-load"],
  [/^Failed to fetch|^Load failed|^NetworkError|network/, "network"],
  [/^Failed to execute|^The (object|node)/, "dom-operation"],
  [/storage|quota/i, "storage"],
  [/React error|[Hh]ydrat/, "react"],
];

const PAGES: readonly ClientErrorReport["page"][] = [
  "about",
  "account",
  "admin",
  "auth",
  "completed-rooms",
  "demo",
  "en",
  "feedback",
  "guides",
  "home",
  "invite",
  "login",
  "preview",
  "privacy",
  "rooms",
  "security",
  "shared-outcomes",
  "team-device",
  "terms",
  "yt",
];

/** 道の先頭だけを残す。続きには招待コードやルームの ID が入る */
function pageOf(pathname: string): ClientErrorReport["page"] {
  const first = pathname.split("/")[1] ?? "";
  if (first === "") return "top";
  return PAGES.find((known) => known === first) ?? "other";
}

const MAX_FRAMES = 3;
const MAX_REPORTS = 5;

export function toClientErrorReport(
  kind: Kind,
  thrown: unknown,
  where: Where,
): ClientErrorReport | null {
  const error = thrown instanceof Error ? thrown : null;
  const own = `${where.origin}/_next/static/`;
  const frames = (error?.stack ?? "")
    .split("\n")
    .filter((line) => line.includes(own))
    .flatMap(
      (line) =>
        line.match(/(turbopack-)?[0-9a-z_~-]{13}\.js:\d+:\d+/)?.[0] ?? [],
    )
    .slice(0, MAX_FRAMES);
  // 拡張機能や外部のスクリプトの例外は直せないので数えない
  if (kind !== "render" && frames.length === 0) return null;
  const name = error?.name ?? "";
  const message = error?.message ?? "";
  return {
    kind,
    name: NAMES.find((known) => known === name) ?? "other",
    code: CODES.find(([pattern]) => pattern.test(message))?.[1] ?? "other",
    page: pageOf(where.pathname),
    frames,
  };
}

/** 同じ例外を 1 回だけ、1 つの画面から決めた件数まで送る */
export function createClientErrorReporter(
  send: (report: ClientErrorReport) => void,
  where: () => Where,
) {
  const sent = new Set<string>();
  return (kind: Kind, thrown: unknown): void => {
    try {
      const report = toClientErrorReport(kind, thrown, where());
      if (!report || sent.size >= MAX_REPORTS) return;
      const key = JSON.stringify(report);
      if (sent.has(key)) return;
      sent.add(key);
      send(report);
    } catch {
      // 知らせられなくても、画面の動きを変えない。
    }
  };
}
