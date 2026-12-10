// Orca automation の precheck。exit 0 のときだけ agent を起こし、やることが無い周回の起動と課金を避ける。
// 条件の正本は docs/loop/reference.md の「ループの一覧」。ここは判定と、GitHub から状態を集める処理だけを持つ。
// 使い方: node scripts/loop/precheck.mts <build|polish|patrol|mend|release|replan>
//         node scripts/loop/precheck.mts next build [--skip N,N]   build が流す1件を JSON で返す
//         node scripts/loop/precheck.mts claim <Issue番号> <worktree>  着手し、ほかの周回と重なっていないか確かめる
//   automation からは origin/develop の precheck.mts を一時ディレクトリへ書き出して実行する。
//   ほかのファイルを import しない（1ファイルだけを書き出して動かすため）。
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Decision = { run: boolean; reason: string };

/** 起こす理由に添える対象の番号。1行に収めるため5件まで */
/** Issue・PR は番号（#N）、bead は ID（ib-xxx）で並べる */
type Ref = number | string;
const numbersOf = (xs: Ref[] | undefined): string => {
  if (!xs?.length) return "";
  const head = xs
    .slice(0, 5)
    .map((n) => (typeof n === "number" ? `#${n}` : n))
    .join(", ");
  return xs.length > 5 ? `${head} ほか${xs.length - 5}件` : head;
};
const withNumbers = (reason: string, xs: Ref[] | undefined) =>
  xs?.length ? `${reason}（${numbersOf(xs)}）` : reason;

export type PatrolState = {
  /** `loop:stop` の open Issue か PR がある（チームの誰でもループを止められる） */
  stopped: boolean;
  /** open の巡回の所見（`loop:ux`）の数 */
  openFindings: number;
  /** 所見がこの数たまったら、人が読むまで巡回しない */
  maxOpenFindings: number;
  /** 前回の巡回で歩いた develop の SHA。記録が無ければ undefined */
  lastSha: string | undefined;
  changedPathsSince: (sha: string) => string[];
};

// 巡回が歩き直す価値のある変更。文書・指示・CI 設定だけの変更では歩かない。
const PATROL_PATHS =
  /^(app|features|components|contracts|lib|workers|public|messages)\//;

export const isStopped = (items: { labels: string[] }[]) =>
  items.some((i) => i.labels.includes("loop:stop"));

export function decidePatrol(s: PatrolState): Decision {
  if (s.stopped)
    return {
      run: false,
      reason: "loop:stop が付いている（チームが止めている）",
    };
  if (s.openFindings >= s.maxOpenFindings)
    return {
      run: false,
      reason: `読まれていない所見が ${s.openFindings} 件ある（上限 ${s.maxOpenFindings}）`,
    };
  if (!s.lastSha) return { run: true, reason: "巡回の記録が無い" };
  const changed = s
    .changedPathsSince(s.lastSha)
    .filter((p) => PATROL_PATHS.test(p));
  return changed.length > 0
    ? {
        run: true,
        reason: `画面・境界の変更 ${changed.length} 件（${s.lastSha.slice(0, 7)}..develop）`,
      }
    : { run: false, reason: "前回の巡回から画面・境界の変更が無い" };
}

type Labels = { labels: string[] };

/** 学校のスクラム用の記録に付けるラベル */
export const SCRUM_RECORD_LABEL = "scrum-record";

export type TypedIssue = Labels & {
  /** Issue type の名前（PBI・Task など） */
  issueType?: string;
  /** 親 Issue の type の名前 */
  parentType?: string;
};

/**
 * 学校のスクラム用の記録：PBI 型の Issue、親が PBI の Issue（Task）、`scrum-record` の付いた Issue。
 * 実績や予定を後から大まかに書いた記録で、題・完了の条件・見積もりは仕様ではないので、ループは拾わない。
 * 現在の Sprint のマイルストーンは bot がほぼ全部の open Issue に付けるので、見分けには使わない。
 */
export function isScrumRecord(i: TypedIssue): boolean {
  return (
    i.labels.includes(SCRUM_RECORD_LABEL) ||
    i.issueType === "PBI" ||
    i.parentType === "PBI"
  );
}

/** メンバーとして書いた Issue だけを人の頼みとして取り込む（README の原則7） */
const MEMBER_ASSOCIATIONS = ["OWNER", "MEMBER", "COLLABORATOR"];
/** 取り込まない印。提案・人の手待ち・記録は GitHub のまま扱う */
const INTAKE_STOP_LABELS = [
  "loop:skip",
  "loop:hold",
  "loop:proposal",
  "loop:stop",
  "loop:log",
  "needs-human",
];

export type IntakeIssue = TypedIssue & {
  number: number;
  title: string;
  url: string;
  assignees: string[];
  authorAssociation: string;
  /** この Issue を閉じる open PR（closing キーワードか Development の連携で結ばれたもの） */
  linkedPrs?: (Labels & { author: string })[];
};

/**
 * replan が bead に取り込む人の Issue（ADR 0043 の第2段）：メンバーが書き、学校の記録でなく、
 * 止める印が無く、担当者がオーナーか未設定で、人の open PR が無く、まだ bead にしていない（imported は取り込んだ Issue 番号）。
 */
export function isIntakeCandidate(
  i: IntakeIssue,
  actor: string,
  imported: Set<number>,
): boolean {
  if (imported.has(i.number)) return false;
  if (isScrumRecord(i)) return false;
  if (!MEMBER_ASSOCIATIONS.includes(i.authorAssociation)) return false;
  // 人が loop:ready を付けた提案は、選ばれたものとして取り込む
  const stops = i.labels.includes("loop:ready")
    ? INTAKE_STOP_LABELS.filter((l) => l !== "loop:proposal")
    : INTAKE_STOP_LABELS;
  if (stops.some((l) => i.labels.includes(l))) return false;
  // ループはオーナーのアカウントで動くので、作者だけでなく loop ラベルでループの PR を見分ける
  if (
    (i.linkedPrs ?? []).some(
      (p) => !(p.author === actor && p.labels.includes("loop")),
    )
  )
    return false;
  return i.assignees.every((a) => a === actor);
}

type Run = { status: string; conclusion: string };

/** 新しい順の run から、完了した最新の結果が失敗かを返す（実行中は飛ばす） */
export function latestConclusionFailed(runs: Run[]): boolean {
  const done = runs.find((r) => r.status === "completed");
  return done ? ["failure", "timed_out"].includes(done.conclusion) : false;
}

const STOPPED: Decision = {
  run: false,
  reason: "loop:stop が付いている（チームが止めている）",
};
const RED: Decision = {
  run: false,
  reason: "develop の CI が赤（先に mend が直す）",
};

// gh CLI が返す Renovate（GitHub App）の author.login。
const RENOVATE = "app/renovate";
const STALLED_AFTER_MS = 3_600_000;
const FAILING_STALLED_AFTER_MS = 900_000;
// 自動マージを待つ Renovate の PR が、チェックが始まらない等で進まないときの見切り。
const AUTO_MERGE_STALLED_AFTER_MS = 86_400_000;

/**
 * ループが流す PR（ループのアカウントの `loop` PR と、Renovate の `dependencies` PR）が1時間動いていない。
 * 通る PR は auto-merge でマージされるので、open のまま動かない PR は誰も進めていない。
 * 周回は auto-merge を予約して CI を待たずに抜けるため、必須チェックが落ちたか競合した PR（failing）は
 * 15分動きが無ければ止まっているとみなし、次の build ですぐ拾う。
 * Renovate が auto-merge を予約した PR（パッチ・マイナー・開発用の依存など）は CI だけで取り込むので、
 * 必須チェックが終わるまで起こさない。終わったのに1時間マージされなければ、取り消された重複実行が
 * 必須チェックに残る等で GitHub が止めているので拾う（#1738）。チェックが始まらないまま1日動かなくても拾う。
 */
export function isStalledPr(
  pr: Labels & {
    author: string;
    updatedAt: string;
    failing?: boolean;
    /** GitHub の auto-merge が予約されている */
    autoMerge?: boolean;
    /** 必須チェックが全部終わっている（requiredChecksSettled） */
    settled?: boolean;
  },
  actor: string,
  now: number,
): boolean {
  if (
    ["needs-human", "blocked", "loop:skip"].some((l) => pr.labels.includes(l))
  )
    return false;
  const carried =
    (pr.labels.includes("loop") && pr.author === actor) ||
    (pr.labels.includes("dependencies") && pr.author === RENOVATE);
  const renovate = pr.author === RENOVATE;
  const after = pr.failing
    ? FAILING_STALLED_AFTER_MS
    : renovate && pr.autoMerge && !pr.settled
      ? AUTO_MERGE_STALLED_AFTER_MS
      : STALLED_AFTER_MS;
  return carried && now - Date.parse(pr.updatedAt) >= after;
}

type CheckRun = {
  name?: string;
  conclusion?: string | null;
  startedAt?: string;
};

// develop の ruleset が求める必須チェック。auto-merge はこれが全部成功するまで待つ。
// browser は PR で回さず、本番の便の前（Deploy の gate）で回す。
const REQUIRED_CHECKS = ["lint", "test", "build", "smoke"];
const FAILED = ["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"];

/**
 * 必須チェックのどれかが落ちたか、develop と競合していて、auto-merge が進まない。
 * 同じ commit の再実行は古い結果も残るので、名前ごとに最後に始まった実行だけを見る。
 */
export function isFailingPr(pr: {
  mergeable?: string;
  statusCheckRollup?: CheckRun[];
}): boolean {
  if (pr.mergeable === "CONFLICTING") return true;
  const latest = new Map<string, CheckRun>();
  for (const c of pr.statusCheckRollup ?? []) {
    if (!REQUIRED_CHECKS.includes(c.name ?? "")) continue;
    const seen = latest.get(c.name ?? "");
    if (!seen || (c.startedAt ?? "") >= (seen.startedAt ?? ""))
      latest.set(c.name ?? "", c);
  }
  return [...latest.values()].some((c) => FAILED.includes(c.conclusion ?? ""));
}

/**
 * 必須チェックが全部、結論（成功・失敗・取り消し・飛ばし）を持っている。実行中や未着手が残れば false。
 * auto-merge はこの後すぐ進むはずなので、open のまま残る PR を止まっているとみなす手がかりにする。
 */
export function requiredChecksSettled(pr: {
  statusCheckRollup?: CheckRun[];
}): boolean {
  const checks = (pr.statusCheckRollup ?? []).filter((c) =>
    REQUIRED_CHECKS.includes(c.name ?? ""),
  );
  return (
    REQUIRED_CHECKS.every((name) => checks.some((c) => c.name === name)) &&
    checks.every((c) => (c.conclusion ?? "") !== "")
  );
}

type Item = { number: number; title: string; url: string };
export type NextPr = Item &
  Labels & {
    author: string;
    updatedAt: string;
    failing?: boolean;
    autoMerge?: boolean;
    settled?: boolean;
  };
export type Next =
  | ({ kind: "pr" } & Item)
  | {
      kind: "bead";
      id: string;
      title: string;
      labels: string[];
      priority: number;
    }
  | { kind: "none"; reason: string };

/** `bd ready --json --brief` の1行。beads は AI 同士の仕事の列（ADR 0043） */
export type ReadyBead = {
  id: string;
  title: string;
  status: string;
  /** 0 が最優先（P0） */
  priority: number;
  labels?: string[];
  created_at: string;
};

/** bead に付けると build が拾わない印。GitHub の `loop:hold`・`needs-human`・`loop:skip` に当たる */
export const BEAD_STOP_LABELS = ["hold", "needs-human", "skip"];

export function isReadyBead(b: ReadyBead): boolean {
  return (
    b.status === "open" &&
    !BEAD_STOP_LABELS.some((l) => (b.labels ?? []).includes(l))
  );
}

export const isBeadId = (s: string) =>
  /^[a-z][a-z0-9]*-[a-z0-9][a-z0-9.]*$/.test(s);

/** `bd update --claim` が断ったときの標準エラーから、先に持った周回を読む */
export function beadClaimHolder(stderr: string): string | undefined {
  return /already claimed by (.+)/.exec(stderr)?.[1]?.trim();
}

/** bead を流す順：優先度 → 古い順 */
const sortBeads = (xs: ReadyBead[]) =>
  [...xs].sort(
    (a, b) =>
      a.priority - b.priority ||
      Date.parse(a.created_at) - Date.parse(b.created_at),
  );

/**
 * build がこの周回で流す1件。止まっている PR（いちばん長く動いていないもの）を先に、
 * 無ければ拾える bead を優先度 → 古い順で1件。skip は本文を読んで見送った番号と ID。
 */
export function pickNext(s: {
  prs: NextPr[];
  /** beads の列（ADR 0043） */
  beads?: ReadyBead[];
  actor: string;
  now: number;
  skip?: Ref[];
}): Next {
  const skip = new Set(s.skip ?? []);
  const pr = s.prs
    .filter((p) => !skip.has(p.number) && isStalledPr(p, s.actor, s.now))
    .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))[0];
  if (pr)
    return { kind: "pr", number: pr.number, title: pr.title, url: pr.url };
  const bead = sortBeads(
    (s.beads ?? []).filter((b) => !skip.has(b.id) && isReadyBead(b)),
  )[0];
  if (bead)
    return {
      kind: "bead",
      id: bead.id,
      title: bead.title,
      labels: bead.labels ?? [],
      priority: bead.priority,
    };
  return {
    kind: "none",
    reason: "止まっている PR も拾える bead も無い",
  };
}

export type BuildState = {
  stopped: boolean;
  developRed: boolean;
  openLoopPrs: number;
  maxOpenLoopPrs: number;
  ready: number;
  /** 止まっている PR（isStalledPr）の数。新しい bead より先に流す */
  stalledPrs: number;
  /** 止まっている PR の番号（流す順） */
  stalledPrNumbers?: number[];
  /** 拾える bead の ID（流す順） */
  readyNumbers?: Ref[];
};

export function decideBuild(s: BuildState): Decision {
  if (s.stopped) return STOPPED;
  if (s.developRed) return RED;
  // 上限より先に見る。止まった PR が上限を埋めると、流す周回まで起きなくなるため。
  if (s.stalledPrs > 0)
    return {
      run: true,
      reason: s.stalledPrNumbers?.length
        ? `止まっている PR が ${s.stalledPrs} 本（先に流す：${numbersOf(s.stalledPrNumbers)}）`
        : `止まっている PR が ${s.stalledPrs} 本（先に流す）`,
    };
  if (s.openLoopPrs >= s.maxOpenLoopPrs)
    return {
      run: false,
      reason: `ループの open PR が ${s.openLoopPrs} 本（上限 ${s.maxOpenLoopPrs}）`,
    };
  return s.ready > 0
    ? {
        run: true,
        reason: withNumbers(`拾える bead が ${s.ready} 件`, s.readyNumbers),
      }
    : { run: false, reason: "拾える bead が無い" };
}

export type PolishState = Omit<
  BuildState,
  "ready" | "stalledPrs" | "stalledPrNumbers" | "readyNumbers"
> & {
  lastAt: string | undefined;
  now: number;
};

const POLISH_INTERVAL_MS = 2 * 3_600_000;

export function decidePolish(s: PolishState): Decision {
  if (s.stopped) return STOPPED;
  if (s.developRed) return RED;
  if (s.openLoopPrs >= s.maxOpenLoopPrs)
    return {
      run: false,
      reason: `ループの open PR が ${s.openLoopPrs} 本（上限 ${s.maxOpenLoopPrs}）`,
    };
  if (s.lastAt && s.now - Date.parse(s.lastAt) < POLISH_INTERVAL_MS)
    return { run: false, reason: "前回の polish から2時間たっていない" };
  return { run: true, reason: "前回の polish から2時間以上たった" };
}

export function decideMend(s: {
  stopped: boolean;
  developRed: boolean;
  /** 失敗した run（workflow・run ID・commit） */
  failedRun?: string;
}): Decision {
  if (s.stopped) return STOPPED;
  return s.developRed
    ? {
        run: true,
        reason: s.failedRun
          ? `develop の CI が赤（${s.failedRun}）`
          : "develop の CI が赤",
      }
    : { run: false, reason: "develop の CI は赤ではない" };
}

export type ReleaseState = {
  stopped: boolean;
  p0Open: number;
  developRed: boolean;
  /** release（本番の写し）に対して develop が進んでいる commit 数 */
  aheadBy: number;
  /** Promote Release か Deploy が実行中・待機中 */
  releaseRunActive: boolean;
};

export function decideRelease(s: ReleaseState): Decision {
  if (s.stopped) return STOPPED;
  if (s.p0Open > 0)
    return {
      run: false,
      reason: `open な P0 が ${s.p0Open} 件（列車を止める）`,
    };
  if (s.developRed) return RED;
  if (s.releaseRunActive)
    return { run: false, reason: "Promote / Deploy が実行中" };
  return s.aheadBy > 0
    ? {
        run: true,
        reason: `本番より develop が ${s.aheadBy} commit 進んでいる`,
      }
    : { run: false, reason: "本番と develop に差が無い" };
}

/** 提案を出してから replan が選んでよくなるまでの時間（人が止めるための猶予） */
const PROPOSAL_GRACE_MS = 6 * 3_600_000;

/**
 * replan が選んでよい提案：`loop:proposal` が付き、付けてから6時間たち、
 * 選ばれ済み・止められた・詰まった印が無い。人の反対コメントは replan が読んで判断する。
 * proposedAt は `loop:proposal` を最後に付けた時刻。取れないときは Issue の作成時刻で数える。
 */
export function isSelectableProposal(
  issue: TypedIssue & { createdAt: string; proposedAt?: string },
  now: number,
): boolean {
  if (!issue.labels.includes("loop:proposal")) return false;
  if (isScrumRecord(issue)) return false;
  if (
    ["loop:ready", "loop:skip", "loop:hold", "needs-human", "blocked"].some(
      (l) => issue.labels.includes(l),
    )
  )
    return false;
  return (
    now - Date.parse(issue.proposedAt ?? issue.createdAt) >= PROPOSAL_GRACE_MS
  );
}

export function decideReplan(s: {
  stopped: boolean;
  ready: number;
  blocked: number;
  /** 選べる提案の数（isSelectableProposal） */
  proposals?: number;
  /** bead に取り込む人の Issue の数（isIntakeCandidate） */
  intake?: number;
  intakeNumbers?: number[];
  readyNumbers?: Ref[];
  blockedNumbers?: Ref[];
  proposalNumbers?: number[];
}): Decision {
  if (s.stopped) return STOPPED;
  if (s.ready < 3)
    return {
      run: true,
      reason: withNumbers(`拾える bead が ${s.ready} 件`, s.readyNumbers),
    };
  if (s.blocked >= 3)
    return {
      run: true,
      reason: withNumbers(`blocked が ${s.blocked} 件`, s.blockedNumbers),
    };
  if ((s.intake ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(
        `取り込む人の Issue が ${s.intake} 件`,
        s.intakeNumbers,
      ),
    };
  if ((s.proposals ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(`選べる提案が ${s.proposals} 件`, s.proposalNumbers),
    };
  return { run: false, reason: "待ち行列は足りている" };
}

type Comment = { author: string; body: string; createdAt: string };

/** 記録 Issue のコメント（古い順）から、actor が書いた `sha:` 行のある最新の記録を読む */
export function lastLog(
  comments: Comment[],
  actor: string,
): { sha?: string; at?: string } {
  for (const c of [...comments].reverse()) {
    if (c.author !== actor) continue;
    const sha = /^sha:\s*([0-9a-f]{40})/m.exec(c.body)?.[1];
    if (sha) return { sha, at: c.createdAt };
  }
  return {};
}

// ---- GitHub から状態を集める（gh CLI を呼ぶだけで、判断は上の関数に置く） ----

const REPO = process.env.IB_LOOP_REPO || "engineer-first/idea-boost";
const ACTOR = process.env.IB_LOOP_ACTOR || "junhat6";

function gh(args: string[]): string {
  return execFileSync("gh", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  }).trim();
}
const ghJson = <T,>(args: string[]): T => JSON.parse(gh(args) || "null") as T;

/**
 * bd（beads）を呼ぶ。bd が無い PC と、beads を初期化していないリポジトリでは undefined を返し、
 * GitHub の Issue だけで今までどおり回す（beads を外せばループは元の形に戻る）。それ以外の失敗は投げ、readBdJson・claimBeadWith が受ける。
 */
function bd(args: string[]): string | undefined {
  try {
    return execFileSync("bd", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
    }).trim();
  } catch (e) {
    const err = e as { code?: string; stderr?: string };
    if (err.code === "ENOENT") return undefined;
    if (
      /No active beads workspace|no beads database found/i.test(
        err.stderr ?? "",
      )
    )
      return undefined;
    throw e;
  }
}
/** bd の失敗を標準エラーの1行にする（stdout は precheck の判定の1行に使う） */
const warnStderr = (m: string) => console.error(m);
const firstLine = (e: unknown) =>
  String((e as { stderr?: string }).stderr || (e as Error).message || e)
    .trim()
    .split("\n")[0];

/**
 * bd の JSON を読む。bd が無い・未初期化は空。それ以外の失敗（ロック・タイムアウト・壊れた JSON）は
 * undefined を返して標準エラーに1行出す（周回は落とさない）。
 */
export function tryReadBdJson<T>(
  run: () => string | undefined,
  warn: (m: string) => void = warnStderr,
): T[] | undefined {
  try {
    const out = run();
    if (!out) return [];
    const v = JSON.parse(out) as unknown;
    if (!Array.isArray(v)) throw new Error("bd の出力が配列でない");
    return v as T[];
  } catch (e) {
    warn(`beads を読めなかった: ${firstLine(e)}`);
    return undefined;
  }
}
/** 読めなければ空の列として続ける（止まっている PR を流す周回は止めない） */
export const readBdJson = <T,>(
  run: () => string | undefined,
  warn: (m: string) => void = warnStderr,
): T[] => tryReadBdJson<T>(run, warn) ?? [];
/**
 * beads の控えを、公開リポジトリの外の控え先（`bd backup init` で決めた場所）へ送る（ADR 0043 の第3段）。
 * 控え先が無い PC では何もしない。失敗しても周回は止めず、標準エラーに1行出す。
 */
export function syncBeadsBackup(
  run: () => string | undefined,
  warn: (m: string) => void = warnStderr,
): boolean {
  try {
    return run() !== undefined;
  } catch (e) {
    const line = firstLine(e);
    if (!/no backup destination configured/i.test(line))
      warn(`beads の控えを送れなかった: ${line}`);
    return false;
  }
}

const tryBdJson = <T,>(args: string[]) =>
  tryReadBdJson<T>(() => bd([...args, "--json"]));
const bdJson = <T,>(args: string[]): T[] => tryBdJson<T>(args) ?? [];

/** build が拾える bead（止める印の付いたものを除く）。流す順 */
function readyBeads(): ReadyBead[] {
  return sortBeads(
    bdJson<ReadyBead>([
      "ready",
      "--brief",
      "-n",
      "0",
      "--exclude-type",
      "epic",
      "--exclude-label",
      BEAD_STOP_LABELS.join(","),
    ]).filter(isReadyBead),
  );
}

type Labeled = { labels: { name: string }[] };
const labelsOf = (xs: Labeled[]) =>
  xs.map((x) => ({ labels: x.labels.map((l) => l.name) }));

const openLabeled = (kind: "issue" | "pr", label: string) =>
  ghJson<Labeled[]>([
    kind,
    "list",
    "-R",
    REPO,
    "--state",
    "open",
    "--label",
    label,
    "-L",
    "100",
    "--json",
    "labels",
  ]);

const stopped = () =>
  isStopped(
    labelsOf([
      ...openLabeled("issue", "loop:stop"),
      ...openLabeled("pr", "loop:stop"),
    ]),
  );

/**
 * develop への push の CI の、完了した最新の run が失敗なら、その run を1行で返す。
 * Browser は develop への push では回さない（本番の便の前の Deploy の gate で回す）。
 * 緑なら undefined。
 */
function failedDevelopRun(): string | undefined {
  for (const wf of ["ci.yml"]) {
    const runs =
      ghJson<(Run & { databaseId: number; headSha: string })[]>([
        "run",
        "list",
        "-R",
        REPO,
        "--workflow",
        wf,
        "--branch",
        "develop",
        "--event",
        "push",
        "-L",
        "5",
        "--json",
        "status,conclusion,databaseId,headSha",
      ]) ?? [];
    if (latestConclusionFailed(runs)) {
      const run = runs.find((r) => r.status === "completed");
      return `${wf} run ${run?.databaseId} / ${run?.headSha.slice(0, 7)}`;
    }
  }
  return undefined;
}

const developRed = () => failedDevelopRun() !== undefined;

const openLoopPrs = () =>
  (
    ghJson<{ number: number }[]>([
      "pr",
      "list",
      "-R",
      REPO,
      "--state",
      "open",
      "--label",
      "loop",
      "-L",
      "100",
      "--json",
      "number",
    ]) ?? []
  ).length;

function openPrs(): NextPr[] {
  return (
    ghJson<
      (Labeled & {
        number: number;
        title: string;
        url: string;
        author: { login: string };
        updatedAt: string;
        mergeable?: string;
        statusCheckRollup?: CheckRun[];
        autoMergeRequest?: unknown;
      })[]
    >([
      "pr",
      "list",
      "-R",
      REPO,
      "--state",
      "open",
      "-L",
      "100",
      "--json",
      "number,title,url,labels,author,updatedAt,mergeable,statusCheckRollup,autoMergeRequest",
    ]) ?? []
  ).map((pr) => ({
    number: pr.number,
    title: pr.title,
    url: pr.url,
    labels: pr.labels.map((l) => l.name),
    author: pr.author?.login ?? "",
    updatedAt: pr.updatedAt,
    failing: isFailingPr(pr),
    autoMerge: pr.autoMergeRequest != null,
    settled: requiredChecksSettled(pr),
  }));
}

/** 止まっている PR の番号を、pickNext が流す順（動いていない時間が長い順）で */
const stalledPrNumbers = () =>
  openPrs()
    .filter((pr) => isStalledPr(pr, ACTOR, Date.now()))
    .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
    .map((pr) => pr.number);

type Nodes<T> = { nodes: T[] };
type GqlIssue = {
  number: number;
  title: string;
  url: string;
  authorAssociation: string;
  labels: Nodes<{ name: string }>;
  issueType: { name: string } | null;
  parent: { issueType: { name: string } | null } | null;
  assignees: Nodes<{ login: string }>;
  closedByPullRequestsReferences: Nodes<{
    author: { login: string } | null;
    labels: Nodes<{ name: string }>;
  }>;
};

// gh issue list の --json は作者の立場と紐づく PR を返さないので GraphQL で読む。1ページ100件を全部たどる。
const ISSUES_QUERY = `query($owner: String!, $name: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $endCursor, states: OPEN, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url authorAssociation
        labels(first: 30) { nodes { name } }
        issueType { name }
        parent { issueType { name } }
        assignees(first: 10) { nodes { login } }
        closedByPullRequestsReferences(first: 10, includeClosedPrs: false) { nodes { author { login } labels(first: 30) { nodes { name } } } }
      }
    }
  }
}`;

function openIssues(): IntakeIssue[] {
  const [owner, name] = REPO.split("/");
  const out = gh([
    "api",
    "graphql",
    "--paginate",
    "-f",
    `query=${ISSUES_QUERY}`,
    "-F",
    `owner=${owner}`,
    "-F",
    `name=${name}`,
    "-q",
    ".data.repository.issues.nodes[]",
  ]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GqlIssue)
    .map((x) => ({
      number: x.number,
      title: x.title,
      url: x.url,
      authorAssociation: x.authorAssociation,
      labels: x.labels.nodes.map((l) => l.name),
      issueType: x.issueType?.name,
      parentType: x.parent?.issueType?.name,
      assignees: x.assignees.nodes.map((a) => a.login),
      linkedPrs: x.closedByPullRequestsReferences.nodes.map((p) => ({
        author: p.author?.login ?? "",
        labels: p.labels.nodes.map((l) => l.name),
      })),
    }));
}

/**
 * bead にした人の Issue の番号（閉じた bead も含む。`external_ref` が `gh-<番号>`）。
 * beads を読めなければ undefined にし、取り込みを止める（読めないまま取り込むと二重になる）。
 */
function importedIssueNumbers(): Set<number> | undefined {
  const xs = tryBdJson<{ external_ref?: string }>(["list", "--all", "-n", "0"]);
  if (!xs) return undefined;
  return new Set(
    xs.flatMap((b) => {
      const n = /^gh-(\d+)$/.exec(b.external_ref ?? "")?.[1];
      return n ? [Number(n)] : [];
    }),
  );
}

/** replan が bead に取り込む人の Issue（古い順） */
function intakeIssues(): IntakeIssue[] {
  const imported = importedIssueNumbers();
  if (!imported) return [];
  return openIssues().filter((i) => isIntakeCandidate(i, ACTOR, imported));
}

function loopBeads() {
  const readyNumbers: Ref[] = readyBeads().map((b) => b.id);
  const blockedNumbers: Ref[] = bdJson<{ id: string }>([
    "list",
    "--status",
    "blocked",
    "-n",
    "0",
  ]).map((b) => b.id);
  return {
    ready: readyNumbers.length,
    readyNumbers,
    blocked: blockedNumbers.length,
    blockedNumbers,
  };
}

function selectableProposals(now: number): number[] {
  const xs =
    ghJson<
      {
        number: number;
        labels: { name: string }[];
        issueType: { name: string } | null;
        createdAt: string;
      }[]
    >([
      "issue",
      "list",
      "-R",
      REPO,
      "--state",
      "open",
      "--label",
      "loop:proposal",
      "-L",
      "100",
      "--json",
      "number,labels,issueType,createdAt",
    ]) ?? [];
  // 選んだ提案は bead になっている（external_ref）。beads を読めなければ選ばない（二重を避ける）
  const imported = importedIssueNumbers();
  if (!imported) return [];
  return xs
    .filter((x) => !imported.has(x.number))
    .filter((x) => {
      const issue = {
        labels: x.labels.map((l) => l.name),
        issueType: x.issueType?.name,
        createdAt: x.createdAt,
      };
      // 作成時刻で6時間たっていなければ、ラベルを付けた時刻も6時間たっていない
      if (!isSelectableProposal(issue, now)) return false;
      const at = proposedAt(x.number);
      // 付けた時刻を読めない提案は、早すぎる選択を避けるため選べない側に数える
      if (at === null) return false;
      return isSelectableProposal({ ...issue, proposedAt: at }, now);
    })
    .map((x) => x.number);
}

/**
 * `loop:proposal` を最後に付けた時刻。付けた記録が無ければ undefined（作成時刻で数える）、
 * timeline を読めなければ null。1件の失敗で replan の判定全体を止めない。
 */
function proposedAt(issueNumber: number): string | undefined | null {
  let out: string;
  try {
    out = gh([
      "api",
      "--paginate",
      `repos/${REPO}/issues/${issueNumber}/timeline`,
      "-q",
      '.[] | select(.event == "labeled" and .label.name == "loop:proposal") | .created_at',
    ]);
  } catch {
    return null;
  }
  const at = out.trim().split("\n").filter(Boolean).at(-1);
  return at || undefined;
}

function logComments(title: string): Comment[] {
  const logIssue = ghJson<{ number: number }[]>([
    "issue",
    "list",
    "-R",
    REPO,
    "--label",
    "loop:log",
    "--state",
    "all",
    "--search",
    `"${title}" in:title`,
    "-L",
    "1",
    "--json",
    "number",
  ]);
  if (!logIssue?.length) return [];
  const comments =
    ghJson<{ author: { login: string }; body: string; createdAt: string }[]>([
      "issue",
      "view",
      String(logIssue[0].number),
      "-R",
      REPO,
      "--json",
      "comments",
      "-q",
      ".comments",
    ]) ?? [];
  return comments.map((c) => ({
    author: c.author?.login ?? "",
    body: c.body,
    createdAt: c.createdAt,
  }));
}

function collectPatrol(): PatrolState {
  // 所見は閉じていない ux の bead（ADR 0043）
  const findings = bdJson<{ id: string }>([
    "list",
    "--label",
    "ux",
    "-n",
    "0",
  ]).length;
  return {
    stopped: stopped(),
    openFindings: findings,
    maxOpenFindings: Number(process.env.IB_LOOP_MAX_OPEN_FINDINGS || 8),
    lastSha: lastLog(logComments("loop: patrol log"), ACTOR).sha,
    changedPathsSince: (sha) => {
      try {
        const files = gh([
          "api",
          `repos/${REPO}/compare/${sha}...develop`,
          "-q",
          ".files[].filename",
        ])
          .split("\n")
          .filter(Boolean);
        // compare API は 300 件で切れる。切れたら「変わった」とみなす。
        return files.length >= 300 ? ["app/(truncated)"] : files;
      } catch {
        // 記録の sha を比べられない（壊れた記録など）ときは歩き直す
        return ["app/(unknown)"];
      }
    },
  };
}

const MAX_OPEN_LOOP_PRS = Number(process.env.IB_LOOP_MAX_OPEN_PRS || 2);

function collectRelease(): ReleaseState {
  const active = ["promote-release.yml", "deploy.yml"].some((wf) =>
    (
      ghJson<Run[]>([
        "run",
        "list",
        "-R",
        REPO,
        "--workflow",
        wf,
        "-L",
        "3",
        "--json",
        "status,conclusion",
      ]) ?? []
    ).some((r) => r.status !== "completed"),
  );
  return {
    stopped: stopped(),
    p0Open: openLabeled("issue", "P0").length,
    developRed: developRed(),
    aheadBy: Number(
      gh([
        "api",
        `repos/${REPO}/compare/release...develop`,
        "-q",
        ".ahead_by",
      ]) || 0,
    ),
    releaseRunActive: active,
  };
}

const LOOPS = {
  patrol: () => decidePatrol(collectPatrol()),
  build: () => {
    // build の precheck は30分ごとに動くので、ここで控えを送る（判定には使わない）
    syncBeadsBackup(() => bd(["backup", "sync"]));
    const { ready, readyNumbers } = loopBeads();
    const stalled = stalledPrNumbers();
    return decideBuild({
      stopped: stopped(),
      developRed: developRed(),
      openLoopPrs: openLoopPrs(),
      maxOpenLoopPrs: MAX_OPEN_LOOP_PRS,
      ready,
      readyNumbers,
      stalledPrs: stalled.length,
      stalledPrNumbers: stalled,
    });
  },
  polish: () =>
    decidePolish({
      stopped: stopped(),
      developRed: developRed(),
      openLoopPrs: openLoopPrs(),
      maxOpenLoopPrs: MAX_OPEN_LOOP_PRS,
      lastAt: lastLog(logComments("loop: polish log"), ACTOR).at,
      now: Date.now(),
    }),
  mend: () => {
    const failedRun = failedDevelopRun();
    return decideMend({
      stopped: stopped(),
      developRed: failedRun !== undefined,
      failedRun,
    });
  },
  release: () => decideRelease(collectRelease()),
  replan: () => {
    const base = { stopped: stopped(), ...loopBeads() };
    const decision = decideReplan(base);
    // 提案を数える API 呼び出しは、ほかの理由で起こすか止めるか決まらないときだけ行う
    if (decision.run || base.stopped) return decision;
    const intake = intakeIssues().map((i) => i.number);
    const proposals = selectableProposals(Date.now());
    return decideReplan({
      ...base,
      intake: intake.length,
      intakeNumbers: intake,
      proposals: proposals.length,
      proposalNumbers: proposals,
    });
  },
};

// automation は一時ディレクトリ（macOS では /var → /private/var の symlink の下）から起動するので、実パスで比べる。
const isMain = (() => {
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(process.argv[1] ?? "")
    );
  } catch {
    return false;
  }
})();

/** `next build [--skip N,N]`：流す1件を JSON で出す。exit 0＝ある、1＝無い */
function runNext(args: string[]): number {
  const i = args.indexOf("--skip");
  const skip: Ref[] =
    i >= 0
      ? (args[i + 1] ?? "")
          .split(",")
          .filter(Boolean)
          .map((x) => (isBeadId(x) ? x : Number(x)))
      : [];
  const next = pickNext({
    prs: openPrs(),
    beads: readyBeads(),
    actor: ACTOR,
    now: Date.now(),
    skip,
  });
  console.log(JSON.stringify(next));
  return next.kind === "none" ? 1 : 0;
}

/** `claim <bead ID> <worktree>`：bead を取る。exit 0＝持った、1＝ほかの周回が先か、取れたか分からない */
function runClaim(args: string[]): number {
  const [id, worktree] = args;
  if (!id || !worktree || !isBeadId(id)) {
    console.error("usage: precheck.mts claim <bead ID> <worktree>");
    return 2;
  }
  return claimBead(id, worktree);
}

/** `intake`：replan が bead に取り込む人の Issue を JSON で出す。exit 0＝ある、1＝無い */
function runIntake(): number {
  const xs = intakeIssues().map(({ number, title, url }) => ({
    number,
    title,
    url,
  }));
  console.log(JSON.stringify(xs));
  return xs.length ? 0 : 1;
}

/**
 * bead の着手。`bd update --claim` は原子的なので、読み直しは要らない。
 * 持ち主は「ib build / <worktree>」。同じ名前で2回 claim しても通るので、worktree ごとに名前を変える。
 */
export function claimBeadWith(
  run: () => string | undefined,
  mine: string,
  warn: (m: string) => void = warnStderr,
): { claimed: boolean; holder: string | null } {
  try {
    if (run() !== undefined) return { claimed: true, holder: mine };
    warn("bd が無いか、beads を初期化していないので取れなかった");
  } catch (e) {
    const holder = beadClaimHolder(String((e as { stderr?: string }).stderr));
    if (holder) return { claimed: false, holder };
    // ロック・タイムアウトなど。取れたか分からないときは取れなかった側に倒す
    warn(`bead を取れなかった: ${firstLine(e)}`);
  }
  return { claimed: false, holder: null };
}

function claimBead(id: string, worktree: string): number {
  const mine = `ib build / ${worktree}`;
  const r = claimBeadWith(
    () => bd(["update", id, "--claim", "--actor", mine]),
    mine,
  );
  console.log(JSON.stringify(r));
  return r.claimed ? 0 : 1;
}

if (isMain && process.argv[2] === "intake") {
  try {
    process.exit(runIntake());
  } catch (e) {
    console.log(JSON.stringify({ error: (e as Error).message.split("\n")[0] }));
    process.exit(3);
  }
} else if (
  isMain &&
  (process.argv[2] === "next" || process.argv[2] === "claim")
) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "next" && rest[0] !== "build") {
    console.error("usage: precheck.mts next build [--skip N,N]");
    process.exit(2);
  }
  try {
    process.exit(cmd === "next" ? runNext(rest.slice(1)) : runClaim(rest));
  } catch (e) {
    console.log(JSON.stringify({ error: (e as Error).message.split("\n")[0] }));
    process.exit(3);
  }
} else if (isMain) {
  const loop = process.argv[2] ?? "";
  if (!Object.hasOwn(LOOPS, loop)) {
    console.error(`usage: precheck.mts <${Object.keys(LOOPS).join("|")}>`);
    process.exit(2);
  }
  try {
    const d = LOOPS[loop as keyof typeof LOOPS]();
    console.log(`${d.run ? "run" : "skip"}: ${d.reason}`);
    process.exit(d.run ? 0 : 1);
  } catch (e) {
    // 状態を読めないときは起こさない（分からない＝起こさない）。exit 3 で skip の理由と区別する。
    console.log(
      `skip: 状態を読めなかった (${(e as Error).message.split("\n")[0]})`,
    );
    process.exit(3);
  }
}
