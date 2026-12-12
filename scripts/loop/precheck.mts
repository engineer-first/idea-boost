// Orca automation の precheck。exit 0 のときだけ agent を起こし、やることが無い周回の起動と課金を避ける。
// 条件の正本は docs/loop/reference.md の「ループの一覧」。ここは判定と、GitHub から状態を集める処理だけを持つ。
// 使い方: node scripts/loop/precheck.mts <build|polish|patrol|mend|release|replan>
//         node scripts/loop/precheck.mts next build [--skip N,N]   build が流す1件を JSON で返す
//         node scripts/loop/precheck.mts claim <Issue番号> <worktree>  着手し、ほかの周回と重なっていないか確かめる
//         node scripts/loop/precheck.mts intake   replan が loop:ready を付けるか決める人の Issue を JSON で返す
//   automation からは origin/develop の precheck.mts を一時ディレクトリへ書き出して実行する。
//   ほかのファイルを import しない（1ファイルだけを書き出して動かすため）。
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Decision = { run: boolean; reason: string };

/** 起こす理由に添える対象の番号。1行に収めるため5件まで */
const numbersOf = (xs: number[] | undefined): string => {
  if (!xs?.length) return "";
  const head = xs
    .slice(0, 5)
    .map((n) => `#${n}`)
    .join(", ");
  return xs.length > 5 ? `${head} ほか${xs.length - 5}件` : head;
};
const withNumbers = (reason: string, xs: number[] | undefined) =>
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

/** メンバーとして書いた Issue だけを人の頼みとして取り込む（AGENTS.md の安全の柵） */
const MEMBER_ASSOCIATIONS = ["OWNER", "MEMBER", "COLLABORATOR"];
/** 取り込まない印。列に入った・提案・人の手待ち・記録 */
const INTAKE_STOP_LABELS = [
  "loop:ready",
  "claimed",
  "blocked",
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
 * replan が `loop:ready` を付けるか決める人の Issue：メンバーが書き、学校の記録でなく、
 * 列に入っておらず止める印も無く、担当者がオーナーか未設定で、人の open PR が無い。
 */
export function isIntakeCandidate(i: IntakeIssue, actor: string): boolean {
  if (isScrumRecord(i)) return false;
  if (!MEMBER_ASSOCIATIONS.includes(i.authorAssociation)) return false;
  if (INTAKE_STOP_LABELS.some((l) => i.labels.includes(l))) return false;
  return noHumanWork(i, actor);
}

/** 人の作業を奪わない：担当者がオーナーか未設定で、人の open PR が紐づいていない */
function noHumanWork(
  i: { assignees: string[]; linkedPrs?: (Labels & { author: string })[] },
  actor: string,
): boolean {
  // ループはオーナーのアカウントで動くので、作者だけでなく loop ラベルでループの PR を見分ける
  if (
    (i.linkedPrs ?? []).some(
      (p) => !(p.author === actor && p.labels.includes("loop")),
    )
  )
    return false;
  return i.assignees.every((a) => a === actor);
}

/** build の列（`loop:ready`）の1件 */
export type ReadyIssue = TypedIssue & {
  assignees: string[];
  /** GitHub の blocked-by で結ばれた前提のうち open の数 */
  openBlockers?: number;
  /** この Issue を閉じる open PR */
  linkedPrs?: (Labels & { author: string })[];
};

/** `loop:ready` に付いていても build が拾わない印 */
const READY_STOP_LABELS = [
  "claimed",
  "blocked",
  "needs-human",
  "loop:skip",
  "loop:hold",
];

/**
 * build が拾ってよい Issue：`loop:ready` があり、着手中・詰まり・人の手待ち・除外・保留が無く、
 * 学校の記録でなく、blocked-by の前提が閉じていて、人の作業と重ならない。
 * ラベルを付けられるのは collaborators と AI だけなので、外の人の Issue は誰かが付けるまで拾わない。
 */
export function isReady(i: ReadyIssue, actor: string): boolean {
  if (!i.labels.includes("loop:ready")) return false;
  if (isScrumRecord(i)) return false;
  if (READY_STOP_LABELS.some((l) => i.labels.includes(l))) return false;
  if ((i.openBlockers ?? 0) > 0) return false;
  return noHumanWork(i, actor);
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
export type NextIssue = Item & ReadyIssue & { createdAt: string };
export type Next =
  | ({ kind: "pr" } & Item)
  | ({ kind: "issue"; labels: string[] } & Item)
  | { kind: "none"; reason: string };

/** 優先度のラベル：`P0`（S1・本番で進めない）→ `P1`（所見の S2 など）→ ほか */
const issueRank = (i: Labels) =>
  i.labels.includes("P0") ? 0 : i.labels.includes("P1") ? 1 : 2;

/** Issue を流す順：優先度 → 古い順 */
const sortIssues = <T extends NextIssue>(xs: T[]) =>
  [...xs].sort(
    (a, b) =>
      issueRank(a) - issueRank(b) ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );

/**
 * build がこの周回で流す1件。止まっている PR（いちばん長く動いていないもの）を先に、
 * 無ければ拾える Issue を優先度 → 古い順で1件。skip は本文を読んで見送った番号。
 */
export function pickNext(s: {
  prs: NextPr[];
  issues: NextIssue[];
  actor: string;
  now: number;
  skip?: number[];
}): Next {
  const skip = new Set(s.skip ?? []);
  const pr = s.prs
    .filter((p) => !skip.has(p.number) && isStalledPr(p, s.actor, s.now))
    .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))[0];
  if (pr)
    return { kind: "pr", number: pr.number, title: pr.title, url: pr.url };
  const issue = sortIssues(
    s.issues.filter((i) => !skip.has(i.number) && isReady(i, s.actor)),
  )[0];
  if (issue)
    return {
      kind: "issue",
      number: issue.number,
      title: issue.title,
      url: issue.url,
      labels: issue.labels,
    };
  return { kind: "none", reason: "止まっている PR も拾える loop:ready も無い" };
}

const CLAIM = /^claimed by ib build \/ (\S+)/;
const CLAIM_RACE_MS = 15 * 60_000;

/**
 * ラベルでの着手は原子的でないので、claim を書いた後に読み直して持ち主を決める。
 * 自分の claim の前後15分にある、ループのアカウントの claim のうち最も早い周回が持つ。
 * それより前の claim は、その周回が claimed を付けていたので今回の選択に残らない（外された後の古い claim）。
 */
export function claimHolder(
  comments: Comment[],
  actor: string,
  mine: string,
): string | undefined {
  const claims = comments
    .filter((c) => c.author === actor)
    .flatMap((c) => {
      const wt = CLAIM.exec(c.body)?.[1];
      return wt ? [{ wt, at: Date.parse(c.createdAt) }] : [];
    });
  const own = claims.filter((c) => c.wt === mine).at(-1);
  if (!own) return undefined;
  return claims
    .filter((c) => Math.abs(c.at - own.at) <= CLAIM_RACE_MS)
    .sort((a, b) => a.at - b.at)[0]?.wt;
}

export type BuildState = {
  stopped: boolean;
  developRed: boolean;
  openLoopPrs: number;
  maxOpenLoopPrs: number;
  ready: number;
  /** 止まっている PR（isStalledPr）の数。新しい Issue より先に流す */
  stalledPrs: number;
  /** 止まっている PR の番号（流す順） */
  stalledPrNumbers?: number[];
  /** 拾える Issue の番号（流す順） */
  readyNumbers?: number[];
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
        reason: withNumbers(
          `拾える loop:ready が ${s.ready} 件`,
          s.readyNumbers,
        ),
      }
    : { run: false, reason: "拾える loop:ready が無い" };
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

/**
 * replan は材料があるときだけ起こす。列が少ないだけでは起こさない（材料が無い周回は何も作れない）。
 * 材料：取り込む人の Issue、選べる提案、詰まった Issue（`blocked`）、3時間動きの無い着手（`claimed`）。
 */
export function decideReplan(s: {
  stopped: boolean;
  /** `loop:ready` を付けるか決める人の Issue の数（isIntakeCandidate） */
  intake?: number;
  intakeNumbers?: number[];
  /** 選べる提案の数（isSelectableProposal） */
  proposals?: number;
  proposalNumbers?: number[];
  /** `loop:ready` と `blocked` の付いた open の Issue の数 */
  blocked?: number;
  blockedNumbers?: number[];
  /** `claimed` のまま3時間動きが無く、ループの open PR も無い Issue の数 */
  staleClaims?: number;
  staleClaimNumbers?: number[];
}): Decision {
  if (s.stopped) return STOPPED;
  if ((s.intake ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(
        `取り込む人の Issue が ${s.intake} 件`,
        s.intakeNumbers,
      ),
    };
  if ((s.blocked ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(`blocked が ${s.blocked} 件`, s.blockedNumbers),
    };
  if ((s.staleClaims ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(
        `3時間動きの無い着手が ${s.staleClaims} 件`,
        s.staleClaimNumbers,
      ),
    };
  if ((s.proposals ?? 0) > 0)
    return {
      run: true,
      reason: withNumbers(`選べる提案が ${s.proposals} 件`, s.proposalNumbers),
    };
  return { run: false, reason: "整える材料が無い" };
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
const stalledPrNumbers = (prs: NextPr[] = openPrs()) =>
  prs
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

/** replan が `loop:ready` を付けるか決める人の Issue（古い順） */
function intakeIssues(): IntakeIssue[] {
  return openIssues().filter((i) => isIntakeCandidate(i, ACTOR));
}

type ListedIssue = {
  number: number;
  title: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  labels: { name: string }[];
  issueType: { name: string } | null;
  parent: { number: number } | null;
  assignees: { login: string }[];
  blockedBy: { nodes: { state: string }[] };
  closedByPullRequestsReferences: { number: number }[];
};

/** ラベルの付いた open の Issue。検索 API ではなく `gh issue list --label` で読む（複数のラベルは全部付いたもの） */
const listIssues = (labels: string[]) =>
  ghJson<ListedIssue[]>([
    "issue",
    "list",
    "-R",
    REPO,
    "--state",
    "open",
    ...labels.flatMap((l) => ["--label", l]),
    "-L",
    "100",
    "--json",
    "number,title,url,createdAt,updatedAt,labels,issueType,parent,assignees,blockedBy,closedByPullRequestsReferences",
  ]) ?? [];

/** 親の Issue の type（学校の記録の Task を見分ける）。親のある Issue は少ないので1件ずつ読む */
function issueTypeOf(n: number): string | undefined {
  return (
    ghJson<{ issueType: { name: string } | null }>([
      "issue",
      "view",
      String(n),
      "-R",
      REPO,
      "--json",
      "issueType",
    ])?.issueType?.name ?? undefined
  );
}

/** build の列：`loop:ready` の open の Issue。紐づく PR は open のものだけを数える */
function readyIssues(prs: NextPr[] = openPrs()): NextIssue[] {
  const open = new Map(prs.map((p) => [p.number, p]));
  return listIssues(["loop:ready"]).map((x) => ({
    number: x.number,
    title: x.title,
    url: x.url,
    createdAt: x.createdAt,
    labels: x.labels.map((l) => l.name),
    issueType: x.issueType?.name,
    parentType: x.parent ? issueTypeOf(x.parent.number) : undefined,
    assignees: x.assignees.map((a) => a.login),
    openBlockers: x.blockedBy.nodes.filter((b) => b.state === "OPEN").length,
    linkedPrs: x.closedByPullRequestsReferences.flatMap((r) => {
      const pr = open.get(r.number);
      return pr ? [{ author: pr.author, labels: pr.labels }] : [];
    }),
  }));
}

/** 拾える Issue の番号（pickNext と同じ順） */
const readyNumbers = (prs?: NextPr[]) =>
  sortIssues(readyIssues(prs).filter((i) => isReady(i, ACTOR))).map(
    (i) => i.number,
  );

const STALE_CLAIM_MS = 3 * 3_600_000;

/** replan の材料のうち、列の詰まり（blocked）と止まった着手（claimed のまま3時間、ループの open PR も無い） */
function stuckIssues(now: number) {
  const prs = new Set(openPrs().map((p) => p.number));
  const blocked = listIssues(["loop:ready", "blocked"]).map((x) => x.number);
  const staleClaims = listIssues(["claimed"])
    .filter(
      (x) =>
        now - Date.parse(x.updatedAt) >= STALE_CLAIM_MS &&
        !x.closedByPullRequestsReferences.some((r) => prs.has(r.number)),
    )
    .map((x) => x.number);
  return {
    blocked: blocked.length,
    blockedNumbers: blocked,
    staleClaims: staleClaims.length,
    staleClaimNumbers: staleClaims,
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
  return xs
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
  return {
    stopped: stopped(),
    // 所見は open の `loop:ux` の Issue
    openFindings: openLabeled("issue", "loop:ux").length,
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
    const prs = openPrs();
    const ready = readyNumbers(prs);
    const stalled = stalledPrNumbers(prs);
    return decideBuild({
      stopped: stopped(),
      developRed: developRed(),
      openLoopPrs: openLoopPrs(),
      maxOpenLoopPrs: MAX_OPEN_LOOP_PRS,
      ready: ready.length,
      readyNumbers: ready,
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
    if (stopped()) return STOPPED;
    const intake = intakeIssues().map((i) => i.number);
    const stuck = stuckIssues(Date.now());
    // 提案を数える API 呼び出し（timeline）は、ほかの材料が無いときだけ行う
    const proposals =
      intake.length || stuck.blocked || stuck.staleClaims
        ? []
        : selectableProposals(Date.now());
    return decideReplan({
      stopped: false,
      intake: intake.length,
      intakeNumbers: intake,
      ...stuck,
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

const jstNow = () =>
  `${new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" }).slice(0, 16)} JST`;

/** `next build [--skip N,N]`：流す1件を JSON で出す。exit 0＝ある、1＝無い */
function runNext(args: string[]): number {
  const i = args.indexOf("--skip");
  const skip =
    i >= 0 ? (args[i + 1] ?? "").split(",").filter(Boolean).map(Number) : [];
  const prs = openPrs();
  const next = pickNext({
    prs,
    issues: readyIssues(prs),
    actor: ACTOR,
    now: Date.now(),
    skip,
  });
  console.log(JSON.stringify(next));
  return next.kind === "none" ? 1 : 0;
}

/** `claim <Issue番号> <worktree>`：claimed と担当者とコメントを付け、読み直して持ち主か確かめる。exit 0＝持った、1＝ほかの周回が先 */
function runClaim(args: string[]): number {
  const [n, worktree] = args;
  if (!/^\d+$/.test(n ?? "") || !worktree) {
    console.error("usage: precheck.mts claim <Issue番号> <worktree>");
    return 2;
  }
  gh([
    "issue",
    "edit",
    n,
    "-R",
    REPO,
    "--add-label",
    "claimed",
    "--add-assignee",
    ACTOR,
  ]);
  gh([
    "issue",
    "comment",
    n,
    "-R",
    REPO,
    "--body",
    `claimed by ib build / ${worktree} / ${jstNow()}`,
  ]);
  const comments = (
    ghJson<{ author: { login: string }; body: string; createdAt: string }[]>([
      "issue",
      "view",
      n,
      "-R",
      REPO,
      "--json",
      "comments",
      "-q",
      ".comments",
    ]) ?? []
  ).map((c) => ({
    author: c.author?.login ?? "",
    body: c.body,
    createdAt: c.createdAt,
  }));
  const holder = claimHolder(comments, ACTOR, worktree);
  console.log(
    JSON.stringify({ claimed: holder === worktree, holder: holder ?? null }),
  );
  return holder === worktree ? 0 : 1;
}

/** `intake`：replan が `loop:ready` を付けるか決める人の Issue を JSON で出す。exit 0＝ある、1＝無い */
function runIntake(): number {
  const xs = intakeIssues().map(({ number, title, url }) => ({
    number,
    title,
    url,
  }));
  console.log(JSON.stringify(xs));
  return xs.length ? 0 : 1;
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
