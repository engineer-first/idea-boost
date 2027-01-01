// 本番（ideaboost.dev）の状態を集め、普段と比べ、直した後を測る。AI は使わない。
// 決まりの正本は docs/loop/production-watch.md。
//
//   node --no-warnings scripts/loop/prod-watch.mts status [--json] [--hours 24]  今の状態を出す（書き込まない）
//   node --no-warnings scripts/loop/prod-watch.mts show <id>...                  問題の中身と、Issue に入れる印を出す
//   node --no-warnings scripts/loop/prod-watch.mts check [--write]               Claude を起こすか決める
//     exit 0 起こす / 1 何もない / 2 使い方の誤り / 3 本番か GitHub を読めない
//     --write を付けると、起こした記録と、直した後の確かめを GitHub に書く
//
// automation からは origin/develop のこのファイルと loop-secret.sh を一時ディレクトリへ書き出して実行する。
// ほかのファイルを import しない。
// ログの文字列は外の人も書けるので、safeText / routeOf を通した値だけを出す。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Workers Logs の保持 */
const RETENTION = 7 * DAY;

// ---- 人が分かる値を落とす ----

/** 画面と API の道の先頭。ここに無い道は、脆弱性を探す機械の要求とみなして数えない */
const KNOWN_ROOTS = new Set(
  "about account admin api auth completed-rooms demo en feedback guides home invite login preview privacy rooms security shared-outcomes sitemap.xml team-device terms yt _next".split(
    " ",
  ),
);
/**
 * 道の 2 つ目からの、決まった区切り。ここに無い区切りは、ID・招待コードか外の人が選んだ文字なので :id にする。
 * 画面を足したら、ここにも足す（prod-watch.spec.ts が app/ と突き合わせる）
 */
const KNOWN_SEGMENTS = new Set(
  "about access account active admin ai-connections ai-participant-seat audit auth callback chunks completed-rooms consume-ticket context continue data delete deletions display-name export feedback flow follow-through graph guest guides health history image images invite join leave link-google lookup mcp me members mockups oauth outcomes overview page prd recent-rooms recover reflection refresh register resume room-creations issue rooms saved-room-flows scenes shared-outcomes start static sync token touch-screens verification voice vote ws".split(
    " ",
  ),
);

/** 道の ID・招待コード・クエリを落とす。知らない道は undefined */
export function routeOf(value: string): string | undefined {
  let path: string;
  try {
    path = new URL(value, "https://ideaboost.dev").pathname;
  } catch {
    return undefined;
  }
  if (path === "/") return "/";
  const parts = path.split("/").slice(1);
  if (!KNOWN_ROOTS.has(parts[0])) return undefined;
  const safe = parts.map((part, i) => {
    if (part === "" || i === 0) return part;
    return KNOWN_SEGMENTS.has(part) ? part : ":id";
  });
  return `/${safe.join("/")}`;
}

/** ログの文を、同じ原因が同じ文になり、人が分かる値を含まない形にする */
export function safeText(value: string): string {
  return (
    value
      .split("\n")[0]
      .replace(/https?:\/\/\S+/g, "<url>")
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<mail>")
      // 引用の中には利用者の書いた文が入りうる。閉じる位置は信用できないので、始まりから後ろを全部捨てる
      .replace(/["'`].*$/, "<str>")
      .replace(/[^\x20-\x7e]+/g, "…")
      .replace(/\/[\w./-]*\d[\w./-]*/g, "<path>")
      .replace(/\b(?=[\w-]*\d)[\w-]{6,}\b/g, "<id>")
      .replace(/\d+/g, "N")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160)
  );
}

/** 構造化したログの、種類を表す値だけを通す */
const token = (v: unknown): string | undefined =>
  typeof v === "string" && /^[A-Za-z][\w.:-]{0,49}$/.test(v) ? v : undefined;

// ---- 束ねる ----

export type LogEvent = {
  timestamp: number;
  source?: unknown;
  $metadata: {
    id?: string;
    service?: string;
    level?: string;
    type?: string;
    message?: string;
    error?: string;
    trigger?: string;
    requestId?: string;
    traceId?: string;
  };
  $workers?: {
    outcome?: string;
    entrypoint?: string;
    eventType?: string;
    durableObjectId?: string;
    scriptVersion?: { id?: string };
    event?: {
      request?: { url?: string; method?: string };
      response?: { status?: number };
    };
  };
};

export type Kind =
  "error" | "warn" | "record" | "http" | "browser" | "ai" | "usage" | "slow";

export type Problem = {
  /** 同じ原因なら、日や版が変わっても同じ値 */
  id: string;
  kind: Kind;
  title: string;
  /** 見た期間の回数（slow は要求の数） */
  count: number;
  /** 比べる期間の 1 日あたりの回数。比べる期間が無い（7 日ぶんを見る）ときは undefined */
  usualPerDay?: number;
  /** 起きた数（1 日あたり）か、遅さ（p95 のミリ秒）。直す前後はこの値で比べる */
  value: number;
  usualValue?: number;
  firstSeen?: string;
  lastSeen?: string;
  /** 影響したルーム・要求の数。どのルームかは出さない */
  rooms?: number;
  requests?: number;
  /** 起きた Worker の版 */
  versions?: string[];
  where?: string[];
  frames?: string[];
  /** 調べる入口：Workers Logs の条件と、コードを探すコマンド */
  query?: unknown;
  look: string;
};

const idOf = (kind: Kind, signature: string) =>
  createHash("sha256")
    .update(`${kind}|${signature}`)
    .digest("hex")
    .slice(0, 10);

const OK_OUTCOMES = ["ok", "canceled", "responseStreamDisconnected"];
const SERVICES = /^idea-flow-(api|app|site|admin)$/;

type Keyed = { kind: Kind; signature: string; literal: string };

const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};

function requestRoute(e: LogEvent): string | undefined {
  const url = e.$workers?.event?.request?.url;
  if (url) return routeOf(url);
  const path = e.$metadata.trigger?.match(/^[A-Z]+ (\/\S*)/)?.[1];
  return path ? routeOf(path) : undefined;
}

/** 1 行のログを、原因を表す文にする。数えないものは undefined */
export function keyOf(e: LogEvent): Keyed | undefined {
  const service = e.$metadata.service ?? "";
  if (!SERVICES.test(service)) return undefined;
  const source = record(e.source);
  const event = token(source.event);
  if (event === "client_error") {
    const name = token(source.name) ?? "Error";
    const code = token(source.code) ?? "other";
    const page = token(source.page) ?? "other";
    // JS のファイル名は版ごとに変わるので、位置は入れず、画面で分ける
    return {
      kind: "browser",
      signature: `${name} ${code} (${page})`,
      literal: "",
    };
  }
  if (event) {
    const detail = ["operation", "status", "kind", "reason", "code", "name"]
      .map((k) => token(source[k]))
      .filter(Boolean);
    const level = e.$metadata.level;
    return {
      kind: level === "error" ? "error" : level === "warn" ? "warn" : "record",
      signature: [event, ...detail].join(" "),
      literal: event,
    };
  }
  if (e.$metadata.type === "cf-worker") {
    const level = e.$metadata.level;
    if (level !== "error" && level !== "warn") return undefined;
    const raw = e.$metadata.error || e.$metadata.message || "";
    const text = safeText(raw);
    const signature = /^at /.test(text) || !text ? "(stack だけの記録)" : text;
    return {
      kind: level,
      signature: `${service}: ${signature}`,
      literal: signature.split(/<|…/)[0].trim(),
    };
  }
  const route = requestRoute(e);
  const outcome = e.$workers?.outcome ?? "ok";
  const at =
    route ??
    [e.$workers?.entrypoint, e.$workers?.eventType].filter(Boolean).join(" ");
  if (!OK_OUTCOMES.includes(outcome))
    return {
      kind: "error",
      signature: `${service}: 止まった（${token(outcome) ?? "unknown"}） ${at}`,
      literal: route ?? "",
    };
  const status = e.$workers?.event?.response?.status ?? 0;
  if (status >= 500)
    return {
      kind: "http",
      // site → app → api と同じ要求が重なって残るので、Worker では分けない
      signature: `${status} ${token(e.$workers?.event?.request?.method) ?? ""} ${route ?? "(知らない道)"}`,
      literal: route ?? "",
    };
  return undefined;
}

const iso = (t: number) => new Date(t).toISOString();
const uniq = <T,>(xs: (T | undefined)[]): T[] => [
  ...new Set(xs.filter((x): x is T => x !== undefined && x !== "")),
];
const round = (n: number) => Math.round(n * 100) / 100;
/** 比べる期間が半日に満たなければ、普段の値は出さない */
const perDay = (n: number, days: number) =>
  days >= 0.5 ? round(n / days) : undefined;

function searchHint(literal: string, route?: string): string {
  const word =
    literal ||
    route
      ?.split("/")
      .filter((p) => p && p !== ":id")
      .at(-1);
  return word
    ? `rg -n -F -- ${JSON.stringify(word)} workers app features lib`
    : "呼び出し元のログの前後を traceId でたどる";
}

/** 同じ原因のログを 1 件に束ねる。from〜to が今、usualFrom〜from が普段 */
export function bundle(
  events: LogEvent[],
  w: { usualFrom: number; from: number; to: number },
): Problem[] {
  const seen = new Set<string>();
  const keyed = events.flatMap((e) => {
    const id = e.$metadata.id;
    if (id && seen.has(id)) return [];
    if (id) seen.add(id);
    const key = keyOf(e);
    return key && e.timestamp < w.to ? [{ e, key }] : [];
  });
  // 例外の行と、その結果の 5xx は 1 つの原因なので、5xx の側を外す
  const explained = new Set(
    keyed
      .filter((x) => x.key.kind === "error")
      .map((x) => x.e.$metadata.traceId ?? x.e.$metadata.requestId)
      .filter(Boolean),
  );
  const groups = new Map<string, { key: Keyed; events: LogEvent[] }>();
  for (const { e, key } of keyed) {
    if (
      key.kind === "http" &&
      explained.has(e.$metadata.traceId ?? e.$metadata.requestId)
    )
      continue;
    const id = idOf(key.kind, key.signature);
    const group = groups.get(id) ?? { key, events: [] };
    group.events.push(e);
    groups.set(id, group);
  }
  const usualDays = (w.from - w.usualFrom) / DAY;
  const days = Math.max((w.to - w.from) / DAY, 1 / 24);
  return [...groups].flatMap(([id, { key, events: all }]) => {
    // 1 つの要求が複数の Worker に残るときは 1 回と数える
    const times = (xs: LogEvent[]) =>
      key.kind === "http"
        ? new Set(xs.map((e) => e.$metadata.traceId ?? e.$metadata.id)).size
        : xs.length;
    const now = all.filter((e) => e.timestamp >= w.from);
    if (now.length === 0) return [];
    const count = times(now);
    const at = all.map((e) => e.timestamp);
    const sources = now.map((e) => record(e.source));
    return [
      {
        id,
        kind: key.kind,
        title: key.signature,
        count,
        usualPerDay: perDay(
          times(all.filter((e) => e.timestamp < w.from)),
          usualDays,
        ),
        value: round(count / days),
        firstSeen: iso(Math.min(...at)),
        lastSeen: iso(Math.max(...at)),
        rooms: uniq(now.map((e) => e.$workers?.durableObjectId)).length,
        requests: uniq(now.map((e) => e.$metadata.requestId)).length,
        versions: uniq(now.map((e) => e.$workers?.scriptVersion?.id)).slice(
          0,
          3,
        ),
        where: uniq([
          ...sources.map((s) =>
            s.event === "client_error" ? token(s.page) : undefined,
          ),
          ...now.map(requestRoute),
        ]).slice(0, 5),
        frames: uniq(
          sources.flatMap((s) =>
            Array.isArray(s.frames)
              ? s.frames.filter(
                  (f) =>
                    typeof f === "string" &&
                    /^(turbopack-)?[0-9a-z_~-]{13}\.js:\d{1,7}:\d{1,9}$/.test(
                      f,
                    ),
                )
              : [],
          ),
        ).slice(0, 5) as string[],
        query: queryHint(key),
        look:
          key.kind === "browser"
            ? "frames の JS を https://ideaboost.dev/_next/static/chunks/ から読み、行:列の前後の文字列で元のコードを探す"
            : searchHint(key.literal, now.map(requestRoute).find(Boolean)),
      },
    ];
  });
}

const eq = (key: string, value: string | number) => ({
  key,
  operation: "eq",
  type: typeof value,
  value,
});

function queryHint(key: Keyed): unknown {
  if (key.kind === "browser") return [eq("event", "client_error")];
  if (key.kind === "http")
    return [
      eq("$workers.event.response.status", Number(key.signature.slice(0, 3))),
    ];
  const first = key.signature.split(" ")[0];
  if (key.literal === first) return [eq("event", first)];
  return key.literal
    ? [
        {
          key: "$metadata.message",
          operation: "includes",
          type: "string",
          value: key.literal,
        },
      ]
    : [eq("$metadata.type", "cf-worker-event")];
}

// ---- 遅さ ----

export type LatencyRow = {
  service: string;
  name: string;
  p95: number;
  count: number;
};

/** 道の ID をまとめる。ID ごとの p95 は回数で重みを付けて平均する（近似） */
export function mergeLatency(rows: LatencyRow[]): LatencyRow[] {
  const merged = new Map<string, LatencyRow>();
  for (const r of rows) {
    if (!SERVICES.test(r.service)) continue;
    const m = /^([A-Z]+) (\/\S*)$/.exec(r.name);
    const route = m ? routeOf(m[2]) : undefined;
    if (m && !route) continue;
    const name = m ? `${m[1]} ${route}` : r.name;
    // 依頼が来るまで待つ作りなので、長いのが正常
    if (route === "/api/mcp" || /\/ws$/.test(route ?? "")) continue;
    const key = `${r.service} ${name}`;
    const old = merged.get(key);
    const count = (old?.count ?? 0) + r.count;
    const p95 = ((old ? old.p95 * old.count : 0) + r.p95 * r.count) / count;
    merged.set(key, { service: r.service, name, p95: Math.round(p95), count });
  }
  return [...merged.values()];
}

export function slowProblems(
  now: LatencyRow[],
  usual: LatencyRow[],
  usualDays: number,
): Problem[] {
  const before = new Map(
    mergeLatency(usual).map((r) => [`${r.service} ${r.name}`, r]),
  );
  return mergeLatency(now).map((r) => {
    const title = `${r.service} ${r.name}`;
    const old = before.get(title);
    return {
      id: idOf("slow", title),
      kind: "slow",
      title,
      count: r.count,
      usualPerDay: perDay(old?.count ?? 0, usualDays),
      value: r.p95,
      // 比べる側の回数が少ないと p95 が 1 回の外れ値になる
      usualValue: old && old.count >= MIN_SLOW_COUNT ? old.p95 : undefined,
      query: [eq("$metadata.service", r.service)],
      look: searchHint("", r.name.split(" ").at(-1)),
    };
  });
}

// ---- Workers AI ----

export type AiRow = {
  model: string;
  code: number;
  count: number;
  neurons: number;
};
/** 本番のコードが呼ぶモデル。ほかは手元の試しなので、失敗を数えない（prod-watch.spec.ts がコードと突き合わせる） */
export const PRODUCT_MODELS = [
  "@cf/qwen/qwen3.8-27b",
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/openai/whisper-large-v3-turbo",
];

export function aiProblems(
  now: AiRow[],
  usual: AiRow[],
  days: number,
  usualDays: number,
): Problem[] {
  return now
    .filter((r) => r.code !== 0 && PRODUCT_MODELS.includes(r.model))
    .map((r) => {
      const title = `Workers AI ${r.model} が失敗（コード ${r.code}）`;
      const old = usual.find((u) => u.model === r.model && u.code === r.code);
      return {
        id: idOf("ai", title),
        kind: "ai",
        title,
        count: r.count,
        usualPerDay: perDay(old?.count ?? 0, usualDays),
        value: round(r.count / days),
        look: searchHint(r.model),
      };
    });
}

// ---- 比べる ----

const MIN_SLOW_COUNT = 20;
/** 普段と比べて、手を打つべきものだけを理由つきで残す */
export function anomalyOf(p: Problem): string | undefined {
  if (p.kind === "slow") {
    if (p.count < MIN_SLOW_COUNT || p.usualValue === undefined)
      return undefined;
    return p.value >= p.usualValue * 1.5 && p.value - p.usualValue >= 500
      ? `遅くなった（p95 ${p.usualValue}ms → ${p.value}ms）`
      : undefined;
  }
  // 利用が少ないので、落ちたものは 2 回、警告・種類の記録・ブラウザの知らせは 5 回で「起きている」とみなす
  const min = ["warn", "record", "browser", "usage"].includes(p.kind) ? 5 : 2;
  if (p.count < min || p.usualPerDay === undefined) return undefined;
  if (p.usualPerDay === 0) return "新しく出た";
  return p.count >= 10 && p.value >= p.usualPerDay * 3
    ? `急に増えた（1 日 ${p.usualPerDay} 回 → ${p.value} 回）`
    : undefined;
}

const WEIGHT: Record<Kind, number> = {
  error: 10,
  http: 10,
  browser: 10,
  ai: 5,
  usage: 2,
  warn: 2,
  record: 1,
  slow: 1,
};
/** 回数の多さと影響の大きさ。遅さは、1 秒を超えた分 × 回数（秒）で数える */
export const impactOf = (p: Problem): number =>
  // 定時の処理は誰も待っていないので、急に遅くなったときだけ扱う
  / (scheduled|alarm)$/.test(p.title)
    ? 0
    : p.kind === "slow"
      ? (Math.max(0, p.value - 1000) / 1000) * p.count
      : WEIGHT[p.kind] * p.count * (1 + Math.min(p.rooms ?? 0, 10));
export const byImpact = (a: Problem, b: Problem) => impactOf(b) - impactOf(a);

// ---- GitHub の記録と突き合わせる ----

export type Comment = { author: string; body: string; createdAt: string };
export type WatchIssue = {
  number: number;
  state: "OPEN" | "CLOSED";
  notPlanned: boolean;
  closedAt?: string;
  body: string;
  comments: Comment[];
  /** この Issue を閉じた PR のマージ commit */
  mergeCommit?: string;
};

/** Issue の本文に置く印。直す前の値を持つ */
export const markerOf = (p: Problem) =>
  `<!-- watch: ${p.id} ${p.kind} before=${p.value} -->`;
export function readMarkers(
  body: string,
): { id: string; kind: Kind; before: number }[] {
  return [
    ...body.matchAll(
      /<!-- watch: ([0-9a-f]{10}) ([a-z]+) before=([\d.]+) -->/g,
    ),
  ].map((m) => ({ id: m[1], kind: m[2] as Kind, before: Number(m[3]) }));
}

type Wake = { mode: string; ids: string[]; at: number };
function wakesOf(log: Comment[], actor: string): Wake[] {
  return log
    .filter((c) => c.author === actor)
    .flatMap((c) => {
      const m = /^watch-wake: (\w+) ([0-9a-f,]+)/m.exec(c.body);
      return m
        ? [{ mode: m[1], ids: m[2].split(","), at: Date.parse(c.createdAt) }]
        : [];
    });
}

/** 続けて成果が無かった回数（新しい順に、improved か anomaly の成果が出るまで） */
export function emptyStreak(log: Comment[], actor: string): number {
  let n = 0;
  for (const c of [...log].reverse()) {
    if (c.author !== actor) continue;
    const result = /^watch-result: (improved|none)/m.exec(c.body)?.[1];
    if (result === "improved") break;
    if (result === "none") n += 1;
  }
  return n;
}

const MAX_WAKES_PER_DAY = 3;
/** ブラウザの知らせは誰でも送れるので、起こす枠を分け、ほかの問題の枠を使わせない */
const MAX_BROWSER_WAKES_PER_DAY = 1;
const MAX_WAKES_PER_PROBLEM = 2;
/** 1 回の起動で渡す数 */
const MAX_PROBLEMS = 3;
const IMPROVE_INTERVAL_DAYS = [1, 2, 4, 7];

export type Plan = {
  run: boolean;
  mode: "anomaly" | "browser" | "improve" | "none";
  reason: string;
  problems: (Problem & { why: string; marker: string })[];
};

/** Claude を起こすか。同じ問題は、Issue があるか 2 回起こしたら、もう知らせない */
export function plan(s: {
  problems: Problem[];
  /** 直近 7 日ぶん。普段と違うものが無い日に、良くする候補を選ぶ */
  weekly: Problem[];
  issues: WatchIssue[];
  log: Comment[];
  actor: string;
  now: number;
  stopped?: boolean;
}): Plan {
  const none = (reason: string): Plan => ({
    run: false,
    mode: "none",
    reason,
    problems: [],
  });
  if (s.stopped) return none("loop:stop が付いている（チームが止めている）");
  const wakes = wakesOf(s.log, s.actor);
  const recent = wakes.filter((w) => s.now - w.at < DAY);
  const today = recent.filter(
    (w) => w.mode === "anomaly" || w.mode === "improve",
  );
  if (today.length >= MAX_WAKES_PER_DAY)
    return none(
      `24 時間に ${today.length} 回起こした（上限 ${MAX_WAKES_PER_DAY}）`,
    );
  // 直している間と、直した結果を確かめる前は知らせない。確かめた後の再発は知らせる
  const tracked = (id: string, mode: "anomaly" | "improve") =>
    s.issues.some((i) => {
      if (!readMarkers(i.body).some((m) => m.id === id)) return false;
      if (
        i.state === "OPEN" ||
        needsVerification(i, s.actor) ||
        needsReopen(i, s.actor)
      )
        return true;
      const age = s.now - Date.parse(i.closedAt ?? "");
      if (i.notPlanned) return age < 30 * DAY;
      // 直近 7 日の集計に、直す前の分が残っている間は候補にしない
      return mode === "improve" && age < 14 * DAY;
    });
  const woken = (id: string) =>
    wakes.filter((w) => w.ids.includes(id) && s.now - w.at < 14 * DAY);
  const open = (mode: "anomaly" | "improve") => (p: Problem) => {
    if (tracked(p.id, mode)) return false;
    const past = woken(p.id);
    return (
      past.length < MAX_WAKES_PER_PROBLEM &&
      past.every((w) => s.now - w.at >= DAY)
    );
  };
  const take = (xs: { p: Problem; why: string }[]) =>
    xs.map(({ p, why }) => ({ ...p, why, marker: markerOf(p) }));
  const found = s.problems
    .filter(open("anomaly"))
    .flatMap((p) => {
      const why = anomalyOf(p);
      return why ? [{ p, why }] : [];
    })
    .sort((a, b) => byImpact(a.p, b.p));
  const anomalies = found
    .filter((x) => x.p.kind !== "browser")
    .slice(0, MAX_PROBLEMS);
  if (anomalies.length > 0)
    return {
      run: true,
      mode: "anomaly",
      reason: `普段と違うものが ${anomalies.length} 件`,
      problems: take(anomalies),
    };
  const browser = found.filter((x) => x.p.kind === "browser").slice(0, 1);
  if (
    browser.length > 0 &&
    recent.filter((w) => w.mode === "browser").length <
      MAX_BROWSER_WAKES_PER_DAY
  )
    return {
      run: true,
      mode: "browser",
      reason: "ブラウザの例外に、普段と違うものがある",
      problems: take(browser),
    };

  const streak = emptyStreak(s.log, s.actor);
  const interval =
    IMPROVE_INTERVAL_DAYS[Math.min(streak, IMPROVE_INTERVAL_DAYS.length - 1)];
  const last = wakes.filter((w) => w.mode === "improve").at(-1);
  // 1 時間の余裕を見て、毎日同じ時刻の起動が 1 日おきにならないようにする
  if (last && s.now - last.at < interval * DAY - HOUR)
    return none(`普段と違うものは無い（次の改善は前回から ${interval} 日後）`);
  const best = s.weekly
    .filter(open("improve"))
    .filter((p) => p.kind !== "browser")
    .filter((p) => (p.kind === "slow" ? impactOf(p) >= 10 : p.count >= 5))
    .sort(byImpact)[0];
  return best
    ? {
        run: true,
        mode: "improve",
        reason: "普段と違うものは無いので、上位を 1 つ良くする",
        problems: take([{ p: best, why: "多い・遅いものの上位" }]),
      }
    : none("普段と違うものも、良くする候補も無い");
}

// ---- 直した後を確かめる ----

export type Verdict = "wait" | "fixed" | "not-fixed" | "unmeasured";

const VIEWS_GONE = "画面の閲覧が急に減った";
/** 本番に出た後の値を、直す前と比べる */
export function verdictOf(s: {
  id?: string;
  kind: Kind;
  before: number;
  /** 出た後の値。遅さは要求の数（count）も見る。0 件なら undefined */
  after?: Problem;
  hours: number;
  /** この種類の記録に欠けがある */
  incomplete?: boolean;
}): Verdict {
  // 読めていない 0 件を「直った」と言わない
  if (s.hours < 24 || s.incomplete) return "wait";
  // 閲覧が戻ったかは、回数の減りでは測れない
  if (s.id === idOf("usage", VIEWS_GONE)) return "unmeasured";
  const full = s.hours >= 6 * 24;
  if (s.kind === "slow") {
    if ((s.after?.count ?? 0) < MIN_SLOW_COUNT)
      return full ? "unmeasured" : "wait";
    return (s.after?.value ?? 0) <= s.before * 0.8 ? "fixed" : "not-fixed";
  }
  // 直していなければ 3 回は出ているはずの時間がたつまで、0 件でも直ったと言わない
  if ((s.before * s.hours) / 24 < 3 && !full) return "wait";
  return (s.after?.value ?? 0) <= s.before * 0.5 ? "fixed" : "not-fixed";
}

/** 閉じた後にまだ確かめていない Issue */
export function needsVerification(i: WatchIssue, actor: string): boolean {
  if (i.state !== "CLOSED" || i.notPlanned || !i.closedAt || !i.mergeCommit)
    return false;
  const closedAt = i.closedAt;
  return !i.comments.some(
    (c) =>
      c.author === actor &&
      /^watch-verify: /m.test(c.body) &&
      c.createdAt >= closedAt,
  );
}
/** 「減っていない」と書いた後、開き直す所で止まった Issue */
export const needsReopen = (i: WatchIssue, actor: string): boolean =>
  i.state === "CLOSED" &&
  !i.notPlanned &&
  i.closedAt !== undefined &&
  i.comments.some(
    (c) =>
      c.author === actor &&
      /^watch-verify: not-fixed/m.test(c.body) &&
      c.createdAt >= (i.closedAt ?? ""),
  );
/** 読めない状態が続いている最初の時刻。読めるようになったら undefined */
export function brokenSince(log: Comment[], actor: string): number | undefined {
  let since: number | undefined;
  for (const c of log) {
    if (c.author !== actor) continue;
    if (c.body.startsWith("watch-ok")) since = undefined;
    else if (c.body.startsWith("watch-error:"))
      since ??= Date.parse(c.createdAt);
  }
  return since;
}
export const failedVerifications = (i: WatchIssue, actor: string) =>
  i.comments.filter(
    (c) => c.author === actor && /^watch-verify: not-fixed/m.test(c.body),
  ).length;

// ---- 集める ----

const ACCOUNT = "b50fc9e60dea7830912d07e616822266";
const POSTHOG_PROJECT = 771180;
const EVENT_LIMIT = 2000;
const here = dirname(fileURLToPath(import.meta.url));

const secret = (name: string) =>
  execFileSync("bash", [join(here, "loop-secret.sh"), "read", name], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  });

const MAX_TRIES = 5;
/** 予約の確認の制限（180 秒）より先に、自分で終わる。時間切れは「起こさない」と扱われるため */
const DEADLINE = Date.now() + 120_000;
const errorLine = (error: unknown) =>
  safeText(String((error as Error).message));
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** 混んでいる（429）・一時の失敗（5xx）は、相手の言う秒数だけ待ってやり直す */
export async function post(
  url: string,
  auth: string,
  body: unknown,
  wait = sleep,
): Promise<unknown> {
  for (let tries = 1; ; tries += 1) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(
        Math.max(1, Math.min(30_000, DEADLINE - Date.now())),
      ),
    });
    if (res.ok) return res.json();
    const retryable = res.status === 429 || res.status >= 500;
    const after = Math.min(
      Number(res.headers.get("retry-after")) || 2 ** tries,
      20,
    );
    if (
      !retryable ||
      tries >= MAX_TRIES ||
      Date.now() + after * 1000 >= DEADLINE
    )
      throw new Error(
        `${new URL(url).hostname} ${STATUS_WORDS[res.status] ?? "failed"}`,
      );
    await wait(after * 1000);
  }
}
const STATUS_WORDS: Record<number, string> = {
  400: "bad-request",
  401: "unauthorized",
  403: "forbidden",
  429: "too-many-requests",
};

// Workers Logs は、1 度に読む量の上限がアカウントで 1 つなので、1 本ずつ送る。
// 24 時間ぶんと 7 日ぶんの集計は同じ記録を読むので、同じ問い合わせは 1 回で済ませる。
// 1 本が最後まで失敗したら、残りも読めないとみなして送らない。
let queue: Promise<unknown> = Promise.resolve();
const answers = new Map<string, Promise<unknown>>();
function postOnce(url: string, auth: string, body: unknown): Promise<unknown> {
  const key = JSON.stringify(body);
  const known = answers.get(key);
  if (known) return known;
  const answer = queue.then(() => post(url, auth, body));
  queue = answer;
  answer.catch(() => {});
  answers.set(key, answer);
  return answer;
}

type Filter = { key: string; operation: string; type: string; value?: unknown };
type Window = { from: number; to: number };

async function telemetry(
  auth: string,
  w: Window,
  view: "events" | "calculations",
  parameters: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const body = (await postOnce(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers/observability/telemetry/query`,
    auth,
    {
      queryId: "prod-watch",
      timeframe: w,
      view,
      limit: view === "events" ? EVENT_LIMIT : 500,
      dry: true,
      parameters: { datasets: ["cloudflare-workers"], ...parameters },
    },
  )) as { success?: boolean; result?: Record<string, unknown> };
  if (!body.success || !body.result)
    throw new Error("Workers Logs の問い合わせが失敗した");
  return body.result;
}

/** 全部の行ではなく、標本から数えた結果か */
const isSampled = (result: Record<string, unknown>) =>
  Number(record(result.statistics).abr_level ?? 1) > 1;

const neq = (key: string, value: string): Filter => ({
  key,
  operation: "neq",
  type: "string",
  value,
});
const EVENT_FILTERS: Filter[][] = [
  // console の警告とエラー、捕まえられなかった例外の行
  [
    eq("$metadata.type", "cf-worker"),
    ...["info", "log", "debug"].map((l) => neq("$metadata.level", l)),
  ],
  // 種類だけを残す構造化したログ（付箋の移動の失敗など）
  [
    { key: "event", operation: "exists", type: "string" },
    neq("event", "client_error"),
  ],
  // 途中で止まった実行
  [
    eq("$metadata.type", "cf-worker-event"),
    ...OK_OUTCOMES.map((o) => neq("$workers.outcome", o)),
  ],
  [
    {
      key: "$workers.event.response.status",
      operation: "gte",
      type: "number",
      value: 500,
    },
  ],
  // ブラウザの例外。誰でも送れるので、上の本物の記録を押し出さないよう別に読む
  [eq("event", "client_error")],
];
const BROWSER_PAGE = EVENT_FILTERS.length - 1;

async function logEvents(auth: string, w: Window) {
  const pages = await Promise.all(
    EVENT_FILTERS.map((filters) => telemetry(auth, w, "events", { filters })),
  );
  const lists = pages.map(
    (p) => (p.events as { events?: LogEvent[] } | undefined)?.events ?? [],
  );
  return {
    events: lists.flat(),
    // 上限まで返ってきたら、古い分が欠けて「普段」が少なく出る
    partial: (["logs", "browser"] as const).filter((source) =>
      pages.some(
        (page, i) =>
          (i === BROWSER_PAGE) === (source === "browser") &&
          (isSampled(page) || lists[i].length >= EVENT_LIMIT),
      ),
    ),
  };
}

/**
 * 長い期間の集計は標本で返り、前後の長さが違うと比べられない（2027-01-01 に 6 日以上で 1/10）。
 * 24 時間ずつ読んで、どの期間も同じ粒度の p95 にそろえる。
 */
export function daysOf(w: Window): Window[] {
  const days: Window[] = [];
  for (let to = w.to; to > w.from; to -= DAY)
    days.push({ from: Math.max(w.from, to - DAY), to });
  return days;
}

async function latency(auth: string, w: Window) {
  const pages = await Promise.all(daysOf(w).map((d) => latencyOfDay(auth, d)));
  return {
    rows: pages.flatMap((p) => p.rows),
    sampled: pages.some((p) => p.sampled),
  };
}

async function latencyOfDay(auth: string, w: Window) {
  let sampled = false;
  const ask = async (filters: Filter[], keys: string[]) => {
    const result = await telemetry(auth, w, "calculations", {
      filters: [eq("$metadata.type", "cf-worker-event"), ...filters],
      calculations: [
        { operator: "p95", key: "$workers.wallTimeMs", keyType: "number" },
      ],
      groupBys: keys.map((value) => ({ type: "string", value })),
      limit: 500,
    });
    const [calc] = result.calculations as {
      aggregates?: {
        value: number;
        count: number;
        groups?: { value: unknown }[];
      }[];
    }[];
    if (!calc) throw new Error("Workers Logs latency is empty");
    sampled ||= isSampled(result);
    return (calc.aggregates ?? []).map((a) => {
      const [service, ...rest] = (a.groups ?? []).map((g) => String(g.value));
      return { service, name: rest.join(" "), p95: a.value, count: a.count };
    });
  };
  const [requests, others] = await Promise.all([
    // 404 の多くは脆弱性を探す機械。WebSocket（101）は接続の長さなので見ない
    ask(
      [
        eq("$workers.eventType", "fetch"),
        {
          key: "$workers.event.response.status",
          operation: "gte",
          type: "number",
          value: 200,
        },
        {
          key: "$workers.event.response.status",
          operation: "lt",
          type: "number",
          value: 400,
        },
      ],
      ["$metadata.service", "$metadata.trigger"],
    ),
    ask(
      [neq("$workers.eventType", "fetch")],
      ["$metadata.service", "$workers.entrypoint", "$workers.eventType"],
    ),
  ]);
  const rows: LatencyRow[] = [...requests, ...others];
  return { rows, sampled };
}

async function aiRows(auth: string, w: Window): Promise<AiRow[]> {
  const body = (await post(
    "https://api.cloudflare.com/client/v4/graphql",
    auth,
    {
      query: `query($a:String!,$f:Time!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){aiInferenceAdaptiveGroups(limit:200,filter:{datetime_geq:$f,datetime_lt:$t}){count dimensions{modelId errorCode} sum{totalNeurons}}}}}`,
      variables: { a: ACCOUNT, f: iso(w.from), t: iso(w.to) },
    },
  )) as {
    errors?: unknown[] | null;
    data?: {
      viewer: {
        accounts: {
          aiInferenceAdaptiveGroups: {
            count: number;
            dimensions: { modelId: string; errorCode: number };
            sum: { totalNeurons: number };
          }[];
        }[];
      };
    };
  };
  if (body.errors?.length || !body.data)
    throw new Error("Workers AI の使用量を読めない");
  return body.data.viewer.accounts[0].aiInferenceAdaptiveGroups.map((g) => ({
    model: g.dimensions.modelId,
    code: g.dimensions.errorCode,
    count: g.count,
    neurons: g.sum.totalNeurons,
  }));
}

export type Usage = {
  event: string;
  result: string;
  now: number;
  usualPerDay?: number;
  people: number;
};

async function usageRows(
  auth: string,
  w: Window & { usualFrom: number },
): Promise<Usage[]> {
  const sec = (t: number) => Math.floor(t / 1000);
  const body = (await post(
    `https://us.i.posthog.com/api/projects/${POSTHOG_PROJECT}/query/`,
    auth,
    {
      query: {
        kind: "HogQLQuery",
        query: `select event, coalesce(toString(properties.result), ''), countIf(toUnixTimestamp(timestamp) >= ${sec(w.from)}), countIf(toUnixTimestamp(timestamp) < ${sec(w.from)}), uniqIf(distinct_id, toUnixTimestamp(timestamp) >= ${sec(w.from)}) from events where toUnixTimestamp(timestamp) >= ${sec(w.usualFrom)} and toUnixTimestamp(timestamp) < ${sec(w.to)} group by 1, 2 order by 3 desc limit 100`,
      },
    },
  )) as { results?: [string, string, number, number, number][] };
  if (!body.results) throw new Error("PostHog の集計を読めない");
  const days = (w.from - w.usualFrom) / DAY;
  return body.results.map(([event, result, now, before, people]) => ({
    event: token(event.replace(/^\$/, "")) ?? "other",
    result: token(result) ?? "",
    now,
    usualPerDay: perDay(before, days),
    people,
  }));
}

/** 使われ方の異常：操作の失敗が増えた、閲覧が急に途切れた */
export function usageProblems(rows: Usage[], days: number): Problem[] {
  const failed = rows
    .filter((r) => r.result === "failed" && r.now > 0)
    .map((r) => ({
      title: `操作の失敗 ${r.event}`,
      r,
      value: round(r.now / days),
    }));
  const views = rows.find((r) => r.event === "pageview");
  // 1 日 20 回に満たない間は、0 件の日があっても普段どおり
  const gone =
    views &&
    views.usualPerDay !== undefined &&
    views.usualPerDay >= 20 &&
    views.now / days < views.usualPerDay * 0.2
      ? [
          {
            title: VIEWS_GONE,
            r: { ...views, usualPerDay: 0 },
            value: views.usualPerDay,
          },
        ]
      : [];
  return [...failed, ...gone].map(({ title, r, value }) => ({
    id: idOf("usage", title),
    kind: "usage",
    title,
    count: Math.max(r.now, title.startsWith("画面") ? 5 : 0),
    usualPerDay: r.usualPerDay,
    value,
    requests: r.people,
    look: searchHint(r.event),
  }));
}

export type Status = {
  at: string;
  hours: number;
  problems: Problem[];
  slowest: { title: string; p95: number; count: number }[];
  ai: { neuronsToday: number; freePerDay: number };
  usage: Usage[];
  /** 読めなかった先・欠けているもの */
  gaps: Gap[];
};

export type Source = "logs" | "browser" | "latency" | "ai" | "usage";
/** 欠けているもの。unreadable は、まったく読めなかった */
export type Gap = { source: Source; unreadable: boolean; text: string };
export const sourceOf = (kind: Kind): Source =>
  kind === "slow"
    ? "latency"
    : kind === "ai" || kind === "usage" || kind === "browser"
      ? kind
      : "logs";

export async function collect(
  now: number,
  hours: number,
  /** 普段の期間も読むか。直した後の値だけを見るときは要らない */
  compare = true,
): Promise<Status> {
  const from = now - hours * HOUR;
  const usualFrom = Math.min(now - RETENTION, from - DAY);
  const w = { usualFrom, from, to: now };
  const current = { from, to: now };
  const usual = {
    from: compare ? Math.max(usualFrom, now - RETENTION) : from,
    to: from,
  };
  const usualDays = (usual.to - usual.from) / DAY;
  const days = hours / 24;
  const gaps: Gap[] = [];
  const optional = async <T,>(
    source: Source,
    f: () => Promise<T>,
    empty: T,
  ) => {
    try {
      return await f();
    } catch (error) {
      gaps.push({
        source,
        unreadable: true,
        text: `${source}: ${errorLine(error)}`,
      });
      return empty;
    }
  };
  const cf = secret("CLOUDFLARE_API_TOKEN_OBSERVE");
  const midnight = Math.floor(now / DAY) * DAY;
  const [logs, fast, slow, aiNow, aiUsual, aiToday, usage] = await Promise.all([
    logEvents(cf, { from: now - RETENTION, to: now }),
    latency(cf, current),
    latency(cf, usual),
    optional("ai", () => aiRows(cf, current), []),
    optional("ai", () => aiRows(cf, usual), []),
    optional("ai", () => aiRows(cf, { from: midnight, to: now }), []),
    optional(
      "usage",
      () =>
        usageRows(secret("POSTHOG_PERSONAL_API_KEY"), {
          ...current,
          usualFrom: usual.from,
        }),
      [],
    ),
  ]);
  for (const source of logs.partial)
    gaps.push({
      source,
      unreadable: false,
      text: "ログの一部だけを読んでいる（上限か標本）。回数が少なく出ている",
    });
  if (fast.sampled || slow.sampled)
    gaps.push({
      source: "latency",
      unreadable: false,
      text: "遅さを標本から数えている",
    });
  // 片方の期間だけ読めると、いつもの失敗が「新しく出た」に見える
  const readable = (source: Source) =>
    !gaps.some((g) => g.source === source && g.unreadable);
  const slows = slowProblems(fast.rows, slow.rows, usualDays);
  return {
    at: iso(now),
    hours,
    problems: [
      ...bundle(logs.events, { ...w, usualFrom: usual.from }),
      ...(readable("ai") ? aiProblems(aiNow, aiUsual, days, usualDays) : []),
      ...usageProblems(usage, days),
      ...slows,
    ].sort(byImpact),
    slowest: slows
      .filter((p) => p.count >= MIN_SLOW_COUNT)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
      .map((p) => ({ title: p.title, p95: p.value, count: p.count })),
    ai: {
      neuronsToday: Math.round(aiToday.reduce((n, r) => n + r.neurons, 0)),
      freePerDay: 10_000,
    },
    usage: usage.filter((u) => u.now > 0),
    gaps,
  };
}

/** 人と Claude が読む短い形 */
export function toMarkdown(s: Status): string {
  const usual = (n?: number) =>
    n === undefined ? "" : `（普段 1 日 ${n} 回）`;
  const line = (p: Problem) =>
    [
      `- \`${p.id}\` [${p.kind}] ${p.title}`,
      `  ${p.count} 回${usual(p.usualPerDay)}${anomalyOf(p) ? `・**${anomalyOf(p)}**` : ""}・ルーム ${p.rooms ?? 0}・要求 ${p.requests ?? 0}${p.firstSeen ? `・初めて ${p.firstSeen}` : ""}`,
      ...(p.where?.length ? [`  場所 ${p.where.join(", ")}`] : []),
      ...(p.frames?.length ? [`  コードの位置 ${p.frames.join(", ")}`] : []),
      ...(p.versions?.length ? [`  版 ${p.versions.join(", ")}`] : []),
      `  調べる ${p.look}`,
    ].join("\n");
  const found = s.problems.filter((p) => p.kind !== "slow");
  const slower = s.problems.filter((p) => p.kind === "slow" && anomalyOf(p));
  return [
    `# 本番の状態 ${s.at}（直近 ${s.hours} 時間）`,
    `## 失敗と警告 ${found.length} 件`,
    ...(found.length ? found.slice(0, 15).map(line) : ["- なし"]),
    ...(slower.length ? ["## 遅くなったもの", ...slower.map(line)] : []),
    "## 遅いもの（p95）",
    ...(s.slowest.length
      ? s.slowest.map((r) => `- ${r.p95}ms ${r.title}（${r.count} 回）`)
      : ["- 比べられる量が無い"]),
    `## Workers AI\n- 今日 ${s.ai.neuronsToday} / 無料 ${s.ai.freePerDay} neurons`,
    "## 使われ方",
    ...(s.usage.length
      ? s.usage
          .slice(0, 12)
          .map(
            (u) =>
              `- ${u.event}${u.result ? ` ${u.result}` : ""} ${u.now} 回・${u.people} 人${usual(u.usualPerDay)}`,
          )
      : ["- 記録なし"]),
    ...(s.gaps.length
      ? ["## 読めなかったもの", ...s.gaps.map((g) => `- ${g.text}`)]
      : []),
  ].join("\n");
}

// ---- GitHub ----

const REPO = process.env.IB_LOOP_REPO || "engineer-first/idea-boost";
const ACTOR = process.env.IB_LOOP_ACTOR || "junhat6";
const LOG_TITLE = "loop: watch log";

const gh = (args: string[]) =>
  execFileSync("gh", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  }).trim();
const ghJson = <T,>(args: string[]): T => JSON.parse(gh(args) || "null") as T;

type RawComment = {
  author: { login: string } | null;
  body: string;
  createdAt: string;
};
const toComments = (xs: RawComment[]): Comment[] =>
  xs.map((c) => ({
    author: c.author?.login ?? "",
    body: c.body,
    createdAt: c.createdAt,
  }));

/** `loop:watch` の Issue。ラベルを付けられるのは collaborators だけなので、外の人の印は混ざらない */
function watchIssues(): WatchIssue[] {
  const raw =
    ghJson<
      {
        number: number;
        state: "OPEN" | "CLOSED";
        stateReason: string;
        closedAt: string | null;
        body: string;
        comments: RawComment[];
        closedByPullRequestsReferences: { number: number }[];
      }[]
    >([
      "issue",
      "list",
      "-R",
      REPO,
      "--label",
      "loop:watch",
      "--state",
      "all",
      "-L",
      "100",
      "--json",
      "number,state,stateReason,closedAt,body,comments,closedByPullRequestsReferences",
    ]) ?? [];
  return raw.map((i) => {
    const issue: WatchIssue = {
      number: i.number,
      state: i.state,
      notPlanned: i.stateReason === "NOT_PLANNED",
      closedAt: i.closedAt ?? undefined,
      body: i.body,
      comments: toComments(i.comments),
      mergeCommit: "-",
    };
    const pr = i.closedByPullRequestsReferences.at(-1)?.number;
    // マージ commit は、確かめる番が来た Issue だけ読む
    issue.mergeCommit =
      pr && needsVerification(issue, ACTOR)
        ? gh([
            "pr",
            "view",
            String(pr),
            "-R",
            REPO,
            "--json",
            "mergeCommit",
            "-q",
            ".mergeCommit.oid // empty",
          ]) || undefined
        : undefined;
    return issue;
  });
}

function watchLog(): { number: number; comments: Comment[] } {
  const found = ghJson<{ number: number; title: string }[]>([
    "issue",
    "list",
    "-R",
    REPO,
    "--label",
    "loop:log",
    "--state",
    "all",
    "-L",
    "50",
    "--json",
    "number,title",
  ])?.find((i) => i.title === LOG_TITLE);
  if (!found) throw new Error(`「${LOG_TITLE}」の Issue が無い`);
  const view = ghJson<{ comments: RawComment[] }>([
    "issue",
    "view",
    String(found.number),
    "-R",
    REPO,
    "--json",
    "comments",
  ]);
  return { number: found.number, comments: toComments(view.comments) };
}

const isStopped = () =>
  (["issue", "pr"] as const).some(
    (kind) =>
      ghJson<unknown[]>([
        kind,
        "list",
        "-R",
        REPO,
        "--state",
        "open",
        "--label",
        "loop:stop",
        "-L",
        "1",
        "--json",
        "number",
      ]).length > 0,
  );

/** commit を含む最初の本番公開の時刻。まだ出ていなければ undefined */
function releasedAt(commit: string, closedAt: string): number | undefined {
  const releases = ghJson<{ tagName: string; publishedAt: string }[]>([
    "release",
    "list",
    "-R",
    REPO,
    "-L",
    "40",
    "--exclude-drafts",
    "--json",
    "tagName,publishedAt",
  ])
    .filter((r) => r.publishedAt > closedAt)
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  for (const r of releases) {
    const status = gh([
      "api",
      `repos/${REPO}/compare/${commit}...${r.tagName}`,
      "-q",
      ".status",
    ]);
    if (status === "ahead" || status === "identical")
      return Date.parse(r.publishedAt);
  }
  return undefined;
}

const comment = (n: number, body: string) =>
  gh(["issue", "comment", String(n), "-R", REPO, "--body", body]);

/** 閉じた Issue を列に戻す。2 回直して減らなければ、同じ直し方を続けず replan に回す */
function reopen(issue: WatchIssue, failures: number): void {
  const n = String(issue.number);
  const labels = failures >= 2 ? "loop:ready,blocked" : "loop:ready";
  gh([
    "issue",
    "edit",
    n,
    "-R",
    REPO,
    "--remove-label",
    "claimed",
    "--add-label",
    labels,
  ]);
  gh(["issue", "reopen", n, "-R", REPO]);
}

async function verifyOne(
  issue: WatchIssue,
  now: number,
  write: boolean,
): Promise<string | undefined> {
  const released = releasedAt(issue.mergeCommit ?? "", issue.closedAt ?? "");
  if (!released) return undefined;
  const hours = Math.min((now - released) / HOUR, RETENTION / HOUR);
  if (hours < 24) return undefined;
  const { problems, gaps } = await collect(now, hours, false);
  const results = readMarkers(issue.body).map((m) => {
    const after = problems.find((p) => p.id === m.id);
    const incomplete = gaps.some((g) => g.source === sourceOf(m.kind));
    return {
      ...m,
      after: after?.value ?? 0,
      verdict: verdictOf({ ...m, after, hours, incomplete }),
    };
  });
  const verdict = (["wait", "not-fixed", "unmeasured", "fixed"] as const).find(
    (v) => results.some((r) => r.verdict === v),
  );
  if (!verdict || verdict === "wait") return undefined;
  const numbers = results
    .map(
      (r) =>
        `${r.id} ${r.kind === "slow" ? "p95" : "1 日あたり"} ${r.before} → ${r.after}`,
    )
    .join("、");
  const line = `watch-verify: ${verdict} #${issue.number}（公開から ${Math.round(hours)} 時間、${numbers}）`;
  if (write) {
    // 先に記録する。開き直す所で止まっても、次の回が needsReopen で続きをする
    comment(issue.number, line);
    if (verdict === "not-fixed")
      reopen(issue, failedVerifications(issue, ACTOR) + 1);
  }
  return line;
}

/** 1 回に確かめる数。1 件ごとに問い合わせが増えるため */
const MAX_VERIFICATIONS = 1;

/** 確かめの失敗で、新しい異常の判定を止めない。1 件ずつ失敗を閉じ込める */
async function verify(
  issues: WatchIssue[],
  now: number,
  write: boolean,
): Promise<void> {
  const one = async (issue: WatchIssue) => {
    if (needsReopen(issue, ACTOR)) {
      if (write) reopen(issue, failedVerifications(issue, ACTOR));
      return `#${issue.number} を開き直す`;
    }
    return verifyOne(issue, now, write);
  };
  const due = issues.filter(
    (i) => needsReopen(i, ACTOR) || needsVerification(i, ACTOR),
  );
  // 待っている Issue が前を塞がないよう、時刻で順番を回す
  const start = due.length ? Math.floor(now / HOUR) % due.length : 0;
  const turn = [...due.slice(start), ...due.slice(0, start)];
  for (const issue of turn.slice(0, MAX_VERIFICATIONS)) {
    try {
      const line = await one(issue);
      if (line) console.error(line);
    } catch (error) {
      console.error(`#${issue.number} を確かめられない: ${errorLine(error)}`);
    }
  }
}

/** 読めないことを「何もない」と言わない。丸 1 日近く続いたら、見張りを直すために Claude を起こす */
function unreadable(
  log: { number: number; comments: Comment[] },
  reason: string,
  now: number,
  write: boolean,
): number {
  console.error(`本番を読めない: ${reason}`);
  const since = brokenSince(log.comments, ACTOR);
  if (since === undefined) {
    if (write) comment(log.number, `watch-error: ${reason}`);
    return 3;
  }
  const woke = wakesOf(log.comments, ACTOR).some(
    (w) => w.mode === "broken" && w.at >= since && now - w.at < 7 * DAY,
  );
  if (now - since < 20 * HOUR || woke) return 3;
  if (write)
    comment(log.number, `watch-wake: broken ${idOf("error", "broken")}`);
  console.log("run: 見張りが 1 日近く本番を読めていない");
  return 0;
}

async function check(write: boolean): Promise<number> {
  const now = Date.now();
  if (isStopped()) {
    console.log("skip: loop:stop が付いている（チームが止めている）");
    return 1;
  }
  const log = watchLog();
  const issues = watchIssues();
  let status: Status;
  let week: Status;
  try {
    [status, week] = await Promise.all([collect(now, 24), collect(now, 168)]);
  } catch (error) {
    return unreadable(log, errorLine(error), now, write);
  }
  const decided = plan({
    problems: status.problems,
    weekly: week.problems,
    issues,
    log: log.comments,
    actor: ACTOR,
    now,
  });
  for (const g of status.gaps) console.error(`欠けているもの: ${g.text}`);
  const lost = status.gaps.find((g) => g.unreadable);
  // 普段と違うものは先に渡す。無い日は、読めない先を直すほうを良くすることより先に扱う
  if (lost && decided.mode !== "anomaly" && decided.mode !== "browser") {
    const code = unreadable(log, lost.text, now, write);
    if (code !== 0) await verify(issues, now, write);
    return code;
  }
  if (!lost && write && brokenSince(log.comments, ACTOR) !== undefined)
    comment(log.number, "watch-ok");
  console.log(`${decided.run ? "run" : "skip"}: ${decided.reason}`);
  if (!decided.run) {
    // 起こす回は待たせない。確かめは、起こさない回に 1 件ずつ進める
    await verify(issues, now, write);
    return 1;
  }
  // 公開の記録には、ログから来た文を書かない。中身は Claude が手元で show を打って読む
  const lines = decided.problems.map(
    (p) => `- ${p.id} ${p.kind} ${p.why}・${p.count} 回`,
  );
  console.log(lines.join("\n"));
  if (write)
    comment(
      log.number,
      `watch-wake: ${decided.mode} ${decided.problems.map((p) => p.id).join(",")}\n\n${lines.join("\n")}`,
    );
  return 0;
}

async function main(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === "status") {
    const at = rest.indexOf("--hours");
    const hours = at >= 0 ? Number(rest[at + 1]) : 24;
    if (!(hours >= 1 && hours <= 168)) {
      console.error("--hours は 1〜168");
      return 2;
    }
    const status = await collect(Date.now(), hours);
    console.log(
      rest.includes("--json")
        ? JSON.stringify(status, null, 1)
        : toMarkdown(status),
    );
    return 0;
  }
  if (command === "show") {
    const now = Date.now();
    const both = await Promise.all([collect(now, 24), collect(now, 168)]);
    const found = rest.map((id) => {
      const [day, week] = both.map((s) => s.problems.find((p) => p.id === id));
      // 普段と違うなら 24 時間の値、良くする候補なら 7 日の値を、直す前の値にする
      const useDay =
        day !== undefined && (!week || anomalyOf(day) !== undefined);
      const p = useDay ? day : week;
      return p
        ? { ...p, hours: useDay ? 24 : 168, marker: markerOf(p) }
        : { id, missing: true };
    });
    console.log(JSON.stringify(found, null, 1));
    return rest.length > 0 ? 0 : 2;
  }
  if (command === "check") return check(rest.includes("--write"));
  console.error(
    "使い方: prod-watch.mts status [--json] [--hours N] | show <id>... | check [--write]",
  );
  return 2;
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`読めない: ${errorLine(error)}`);
    process.exitCode = 3;
  }
}
