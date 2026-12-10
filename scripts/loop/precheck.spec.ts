// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type BuildState,
  beadClaimHolder,
  claimBeadWith,
  decideBuild,
  decideMend,
  decidePatrol,
  decidePolish,
  decideRelease,
  decideReplan,
  isBeadId,
  isFailingPr,
  isIntakeCandidate,
  isReadyBead,
  isScrumRecord,
  isSelectableProposal,
  isStalledPr,
  isStopped,
  lastLog,
  latestConclusionFailed,
  type PatrolState,
  pickNext,
  type ReleaseState,
  readBdJson,
  requiredChecksSettled,
  syncBeadsBackup,
  tryReadBdJson,
} from "./precheck.mts";

const NOW = Date.parse("2026-11-24T12:00:00+09:00");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const ACTOR = "loop-bot";
const SHA = "a".repeat(40);

const state = (over: Partial<PatrolState> = {}): PatrolState => ({
  stopped: false,
  openFindings: 0,
  maxOpenFindings: 5,
  lastSha: SHA,
  changedPathsSince: () => ["features/room/ui/room-shell.tsx"],
  ...over,
});

describe("isStopped: チームの誰でも loop:stop 1つで止められる", () => {
  it("open の Issue か PR のどちらかに loop:stop があれば止める", () => {
    expect(isStopped([{ labels: ["bug"] }])).toBe(false);
    expect(isStopped([{ labels: ["bug"] }, { labels: ["loop:stop"] }])).toBe(
      true,
    );
  });
});

describe("decidePatrol: 前回の巡回から画面か境界が変わり、所見を読む余裕があるとき起こす", () => {
  it("止められていれば起こさない", () => {
    expect(decidePatrol(state({ stopped: true })).run).toBe(false);
  });

  it("読まれていない所見がたまっていれば起こさない", () => {
    const d = decidePatrol(state({ openFindings: 8, maxOpenFindings: 8 }));
    expect(d.run).toBe(false);
    expect(d.reason).toContain("8");
    expect(
      decidePatrol(state({ openFindings: 7, maxOpenFindings: 8 })).run,
    ).toBe(true);
  });

  it("巡回の記録が無ければ起こす", () => {
    expect(decidePatrol(state({ lastSha: undefined })).run).toBe(true);
  });

  it("画面・境界のコードが変わっていれば起こし、文書だけなら起こさない", () => {
    expect(decidePatrol(state()).run).toBe(true);
    expect(
      decidePatrol(
        state({
          changedPathsSince: () => ["docs/prd.md", ".github/workflows/ci.yml"],
        }),
      ).run,
    ).toBe(false);
  });
});

const intake = (over = {}) => ({
  number: 1,
  title: "人の Issue",
  url: "u/1",
  labels: [] as string[],
  assignees: [] as string[],
  authorAssociation: "MEMBER",
  ...over,
});

describe("isScrumRecord: 学校のスクラム用の記録（PBI・その Task）は仕様でも指示でもない", () => {
  it("PBI 型、親が PBI の Issue、scrum-record ラベルの Issue は記録", () => {
    expect(isScrumRecord({ labels: [], issueType: "PBI" })).toBe(true);
    expect(
      isScrumRecord({ labels: [], issueType: "Task", parentType: "PBI" }),
    ).toBe(true);
    expect(isScrumRecord({ labels: ["scrum-record"] })).toBe(true);
  });
  it("親の無い Task や Bug は記録ではない", () => {
    expect(isScrumRecord({ labels: [], issueType: "Task" })).toBe(false);
    expect(isScrumRecord({ labels: ["bug"], issueType: "Bug" })).toBe(false);
  });
  it("人の Issue の取り込み（intake）でも記録を拾わない", () => {
    const i = intake({ issueType: "PBI" });
    expect(isIntakeCandidate(i, ACTOR, new Set())).toBe(false);
    expect(
      isIntakeCandidate(
        intake({ issueType: "Task", parentType: "PBI" }),
        ACTOR,
        new Set(),
      ),
    ).toBe(false);
    expect(
      isIntakeCandidate(intake({ labels: ["scrum-record"] }), ACTOR, new Set()),
    ).toBe(false);
  });
  it("replan は記録の提案を選ばない", () => {
    expect(
      isSelectableProposal(
        {
          labels: ["loop:proposal", "scrum-record"],
          createdAt: hoursAgo(48),
        },
        NOW,
      ),
    ).toBe(false);
  });
});

describe("isIntakeCandidate: replan が bead に取り込む人の Issue（ADR 0043 の第2段）", () => {
  const none = new Set<number>();
  it("メンバーが書き、担当がオーナーか未設定で、止める印が無く、まだ取り込んでいないものだけ", () => {
    expect(isIntakeCandidate(intake(), ACTOR, none)).toBe(true);
    expect(isIntakeCandidate(intake(), ACTOR, new Set([1]))).toBe(false);
    for (const a of ["NONE", "CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR"])
      expect(
        isIntakeCandidate(intake({ authorAssociation: a }), ACTOR, none),
      ).toBe(false);
    expect(
      isIntakeCandidate(intake({ assignees: ["teammate"] }), ACTOR, none),
    ).toBe(false);
    expect(isIntakeCandidate(intake({ assignees: [ACTOR] }), ACTOR, none)).toBe(
      true,
    );
    for (const l of [
      "loop:skip",
      "loop:hold",
      "loop:proposal",
      "loop:stop",
      "loop:log",
      "needs-human",
    ])
      expect(isIntakeCandidate(intake({ labels: [l] }), ACTOR, none)).toBe(
        false,
      );
  });
  it("提案は、人が loop:ready を付けて選んだときだけ取り込む", () => {
    expect(
      isIntakeCandidate(intake({ labels: ["loop:proposal"] }), ACTOR, none),
    ).toBe(false);
    expect(
      isIntakeCandidate(
        intake({ labels: ["loop:proposal", "loop:ready"] }),
        ACTOR,
        none,
      ),
    ).toBe(true);
  });
  it("人の open PR が紐づいていれば取り込まない（ループの PR だけは数えない）", () => {
    const linked = (author: string, labels: string[]) =>
      intake({ linkedPrs: [{ author, labels }] });
    expect(isIntakeCandidate(linked("teammate", ["loop"]), ACTOR, none)).toBe(
      false,
    );
    expect(isIntakeCandidate(linked(ACTOR, []), ACTOR, none)).toBe(false);
    expect(isIntakeCandidate(linked(ACTOR, ["loop"]), ACTOR, none)).toBe(true);
  });
});

describe("pickNext: build が流す1件を選ぶ（止まっている PR → bead の優先度 → 古い順）", () => {
  const pr = (number: number, h: number, labels = ["loop"]) => ({
    number,
    title: `PR ${number}`,
    url: `u/${number}`,
    labels,
    author: ACTOR,
    updatedAt: hoursAgo(h),
  });
  const bead = (id: string, priority: number, h: number) => ({
    id,
    title: id,
    status: "open",
    priority,
    created_at: hoursAgo(h),
  });
  const pick = (over: Partial<Parameters<typeof pickNext>[0]> = {}) =>
    pickNext({ prs: [], actor: ACTOR, now: NOW, ...over });

  it("止まっている PR があれば、bead より先に、いちばん長く動いていない1本を返す", () => {
    expect(
      pick({
        prs: [pr(1, 2), pr(2, 5), pr(3, 0.5)],
        beads: [bead("ib-a", 0, 1)],
      }),
    ).toMatchObject({ kind: "pr", number: 2 });
  });

  it("見送った番号と ID を skip すると、次の1件を返す", () => {
    const beads = [bead("ib-a", 2, 9), bead("ib-b", 2, 1)];
    expect(pick({ beads, skip: ["ib-a"] })).toMatchObject({ id: "ib-b" });
    expect(pick({ prs: [pr(1, 2)], beads, skip: [1] })).toMatchObject({
      kind: "bead",
      id: "ib-a",
    });
  });

  it("何も無ければ none と理由を返す", () => {
    expect(pick({ prs: [pr(3, 0.5)] })).toEqual({
      kind: "none",
      reason: "止まっている PR も拾える bead も無い",
    });
  });
});

describe("latestConclusionFailed: develop の最新の完了した run が失敗か", () => {
  it("実行中の run は飛ばし、完了した最新の結果で決める", () => {
    expect(
      latestConclusionFailed([
        { status: "in_progress", conclusion: "" },
        { status: "completed", conclusion: "failure" },
      ]),
    ).toBe(true);
    expect(
      latestConclusionFailed([
        { status: "completed", conclusion: "success" },
        { status: "completed", conclusion: "failure" },
      ]),
    ).toBe(false);
    expect(latestConclusionFailed([])).toBe(false);
  });
});

describe("decideBuild: 拾える改善があり、develop が緑で、ループの PR が詰まっていないとき起こす", () => {
  const build = (over: Partial<BuildState> = {}): BuildState => ({
    stopped: false,
    developRed: false,
    openLoopPrs: 0,
    maxOpenLoopPrs: 2,
    ready: 1,
    stalledPrs: 0,
    ...over,
  });
  it("条件がそろえば起こす", () => {
    expect(decideBuild(build()).run).toBe(true);
  });
  it("止められている・develop が赤・PR が上限・拾える Issue が無いなら起こさない", () => {
    expect(decideBuild(build({ stopped: true })).run).toBe(false);
    expect(decideBuild(build({ developRed: true })).reason).toContain("mend");
    expect(decideBuild(build({ openLoopPrs: 2 })).run).toBe(false);
    expect(decideBuild(build({ ready: 0 })).run).toBe(false);
  });
});

describe("decideBuild: 止まっている PR があれば、新しい Issue より先に流すために起こす", () => {
  const base: BuildState = {
    stopped: false,
    developRed: false,
    openLoopPrs: 0,
    maxOpenLoopPrs: 2,
    ready: 0,
    stalledPrs: 1,
  };
  it("拾える Issue が無くても、ループの PR が上限でも起こす", () => {
    expect(decideBuild(base)).toEqual({
      run: true,
      reason: "止まっている PR が 1 本（先に流す）",
    });
    expect(decideBuild({ ...base, openLoopPrs: 2 }).run).toBe(true);
  });
  it("止められている・develop が赤なら起こさない", () => {
    expect(decideBuild({ ...base, stopped: true }).run).toBe(false);
    expect(decideBuild({ ...base, developRed: true }).run).toBe(false);
  });
});

describe("isStalledPr: ループが流す PR が1時間動いていなければ止まっている", () => {
  const pr = (over: Partial<Parameters<typeof isStalledPr>[0]> = {}) => ({
    labels: ["loop"],
    author: ACTOR,
    updatedAt: hoursAgo(2),
    ...over,
  });
  it("ループの PR（loop ラベル・ループのアカウント）が1時間動いていなければ止まっている", () => {
    expect(isStalledPr(pr(), ACTOR, NOW)).toBe(true);
  });
  it("Renovate の依存更新 PR も同じ（メジャー・0.x・CI が落ちたまとめ PR）", () => {
    expect(
      isStalledPr(
        pr({ labels: ["dependencies"], author: "app/renovate" }),
        ACTOR,
        NOW,
      ),
    ).toBe(true);
  });
  it("自動マージを待つ Renovate の PR は、必須チェックが落ちるまで起こさない（AI を使わず CI だけで取り込む）", () => {
    const renovate = (over: Partial<Parameters<typeof isStalledPr>[0]>) =>
      pr({ labels: ["dependencies"], author: "app/renovate", ...over });
    expect(isStalledPr(renovate({ autoMerge: true }), ACTOR, NOW)).toBe(false);
    expect(
      isStalledPr(
        renovate({ autoMerge: true, failing: true, updatedAt: hoursAgo(0.3) }),
        ACTOR,
        NOW,
      ),
    ).toBe(true);
  });
  it("自動マージを待つ Renovate の PR も、1日動かなければ止まっているとみなす（チェックが始まらない等）", () => {
    expect(
      isStalledPr(
        pr({
          labels: ["dependencies"],
          author: "app/renovate",
          autoMerge: true,
          updatedAt: hoursAgo(25),
        }),
        ACTOR,
        NOW,
      ),
    ).toBe(true);
  });
  it("自動マージを待つ Renovate の PR でも、必須チェックが全部終わって1時間マージされなければ止まっている（#1738）", () => {
    // チェックが通れば auto-merge は数分で進む。終わったのに open のままなら、
    // 取り消された重複実行が必須チェックに残る等で GitHub が止めている。
    const renovate = (over: Partial<Parameters<typeof isStalledPr>[0]>) =>
      pr({
        labels: ["dependencies"],
        author: "app/renovate",
        autoMerge: true,
        settled: true,
        ...over,
      });
    expect(isStalledPr(renovate({ updatedAt: hoursAgo(2) }), ACTOR, NOW)).toBe(
      true,
    );
    expect(
      isStalledPr(renovate({ updatedAt: hoursAgo(0.5) }), ACTOR, NOW),
    ).toBe(false);
    expect(
      isStalledPr(
        renovate({ settled: false, updatedAt: hoursAgo(2) }),
        ACTOR,
        NOW,
      ),
    ).toBe(false);
  });
  it("動きがあって1時間たっていなければ、周回が作業中とみなす", () => {
    expect(isStalledPr(pr({ updatedAt: hoursAgo(0.5) }), ACTOR, NOW)).toBe(
      false,
    );
  });
  it("人の PR は、ラベルが付いていても数えない", () => {
    expect(isStalledPr(pr({ author: "teammate" }), ACTOR, NOW)).toBe(false);
    expect(
      isStalledPr(
        pr({ labels: ["dependencies"], author: "teammate" }),
        ACTOR,
        NOW,
      ),
    ).toBe(false);
    expect(isStalledPr(pr({ labels: [] }), ACTOR, NOW)).toBe(false);
  });
  it("必須チェックが落ちたか競合した PR は、15分動きが無ければすぐ止まっているとみなす", () => {
    // 周回は auto-merge を予約して抜けるので、落ちた PR を直す周回は残っていない。
    // 1時間待たずに次の build で拾う。直している周回の push を奪わないよう15分は待つ。
    const hours = (h: number) => hoursAgo(h);
    expect(
      isStalledPr(pr({ updatedAt: hours(0.3), failing: true }), ACTOR, NOW),
    ).toBe(true);
    expect(
      isStalledPr(pr({ updatedAt: hours(0.2), failing: true }), ACTOR, NOW),
    ).toBe(false);
    expect(
      isStalledPr(pr({ updatedAt: hours(0.3), failing: false }), ACTOR, NOW),
    ).toBe(false);
  });
  it.each(["needs-human", "blocked", "loop:skip"])(
    "%s が付いた PR は数えない（同じ PR で起こし続けない）",
    (label) => {
      expect(isStalledPr(pr({ labels: ["loop", label] }), ACTOR, NOW)).toBe(
        false,
      );
    },
  );
});

describe("isFailingPr: auto-merge が進まない PR を見分ける", () => {
  it("必須チェックが落ちたか、develop と競合していれば進まない", () => {
    expect(
      isFailingPr({
        statusCheckRollup: [{ name: "test", conclusion: "FAILURE" }],
      }),
    ).toBe(true);
    expect(isFailingPr({ mergeable: "CONFLICTING" })).toBe(true);
  });
  it("同じ名前のチェックは最後に始まった実行だけを見る（再実行で通った失敗は数えない）", () => {
    expect(
      isFailingPr({
        statusCheckRollup: [
          {
            name: "test",
            conclusion: "FAILURE",
            startedAt: "2026-11-27T03:00:00Z",
          },
          {
            name: "test",
            conclusion: "SUCCESS",
            startedAt: "2026-11-27T03:10:00Z",
          },
        ],
      }),
    ).toBe(false);
  });
  it("必須でないチェックの失敗と、実行中・成功は数えない（auto-merge はそのまま進む）", () => {
    expect(
      isFailingPr({
        mergeable: "MERGEABLE",
        statusCheckRollup: [
          { name: "chromatic", conclusion: "FAILURE" },
          { name: "test", conclusion: "" },
          { name: "lint", conclusion: "SUCCESS" },
        ],
      }),
    ).toBe(false);
  });
});

describe("requiredChecksSettled: 必須チェックが全部終わったか", () => {
  const check = (name: string, conclusion: string) => ({
    name,
    conclusion,
    startedAt: "2026-12-05T14:13:00Z",
  });
  const all = ["lint", "test", "build"].map((n) => check(n, "SUCCESS"));
  it("必須チェックが全部結論を持てば終わっている（取り消し・飛ばしも結論に数える）", () => {
    expect(
      requiredChecksSettled({
        statusCheckRollup: [
          ...all,
          check("smoke", "SKIPPED"),
          check("build", "CANCELLED"),
        ],
      }),
    ).toBe(true);
  });
  it("browser は PR で回らない（本番の便の前で回す）ので、無くても終わっている", () => {
    expect(
      requiredChecksSettled({
        statusCheckRollup: [...all, check("smoke", "SUCCESS")],
      }),
    ).toBe(true);
  });
  it("実行中か、まだ始まっていない必須チェックがあれば終わっていない", () => {
    expect(
      requiredChecksSettled({
        statusCheckRollup: [...all, check("smoke", "")],
      }),
    ).toBe(false);
    expect(requiredChecksSettled({ statusCheckRollup: all })).toBe(false);
    expect(requiredChecksSettled({})).toBe(false);
  });
});

describe("decidePolish: 前回から2時間以上たち、develop が緑のとき起こす", () => {
  const now = NOW;
  it("前回の記録から2時間たっていなければ起こさない", () => {
    const base = {
      stopped: false,
      developRed: false,
      openLoopPrs: 0,
      maxOpenLoopPrs: 2,
      now,
    };
    expect(decidePolish({ ...base, lastAt: hoursAgo(1) }).run).toBe(false);
    expect(decidePolish({ ...base, lastAt: hoursAgo(3) }).run).toBe(true);
    expect(decidePolish({ ...base, lastAt: undefined }).run).toBe(true);
    expect(
      decidePolish({ ...base, lastAt: undefined, developRed: true }).run,
    ).toBe(false);
    expect(
      decidePolish({ ...base, lastAt: undefined, openLoopPrs: 2 }).run,
    ).toBe(false);
  });
});

describe("decideMend: develop の CI か Browser が赤のときだけ起こす", () => {
  it("赤なら起こし、緑なら起こさない。止められていれば起こさない", () => {
    expect(decideMend({ stopped: false, developRed: true }).run).toBe(true);
    expect(decideMend({ stopped: false, developRed: false }).run).toBe(false);
    expect(decideMend({ stopped: true, developRed: true }).run).toBe(false);
  });
});

describe("decideRelease: 本番より develop が進み、止める理由が無いとき列車を出す", () => {
  const rel = (over: Partial<ReleaseState> = {}): ReleaseState => ({
    stopped: false,
    p0Open: 0,
    developRed: false,
    aheadBy: 3,
    releaseRunActive: false,
    ...over,
  });
  it("条件がそろえば起こす", () => {
    expect(decideRelease(rel()).run).toBe(true);
  });
  it("P0・赤・差分なし・実行中・停止のどれかで起こさない", () => {
    expect(decideRelease(rel({ p0Open: 1 })).reason).toContain("P0");
    expect(decideRelease(rel({ developRed: true })).run).toBe(false);
    expect(decideRelease(rel({ aheadBy: 0 })).run).toBe(false);
    expect(decideRelease(rel({ releaseRunActive: true })).run).toBe(false);
    expect(decideRelease(rel({ stopped: true })).run).toBe(false);
  });
});

describe("decideReplan: 拾える改善が減ったか、詰まりがたまったとき起こす", () => {
  it("未着手が3件未満か blocked が3件以上で起こす", () => {
    expect(decideReplan({ stopped: false, ready: 2, blocked: 0 }).run).toBe(
      true,
    );
    expect(decideReplan({ stopped: false, ready: 5, blocked: 3 }).run).toBe(
      true,
    );
    expect(decideReplan({ stopped: false, ready: 5, blocked: 0 }).run).toBe(
      false,
    );
    expect(decideReplan({ stopped: true, ready: 0, blocked: 0 }).run).toBe(
      false,
    );
  });

  it("待ち行列が足りていても、選べる提案があれば起こす（オーナーの返事を待たない）", () => {
    expect(
      decideReplan({ stopped: false, ready: 5, blocked: 0, proposals: 1 }).run,
    ).toBe(true);
    expect(
      decideReplan({ stopped: false, ready: 5, blocked: 0, proposals: 0 }).run,
    ).toBe(false);
    expect(
      decideReplan({ stopped: true, ready: 5, blocked: 0, proposals: 1 }).run,
    ).toBe(false);
  });
});

describe("isSelectableProposal: 出して6時間たち、止められていない提案だけを選べる", () => {
  const proposal = (labels: string[], h: number) => ({
    labels: ["loop:proposal", ...labels],
    createdAt: hoursAgo(h),
  });
  it("6時間たった提案は選べる", () => {
    expect(isSelectableProposal(proposal([], 6), NOW)).toBe(true);
  });
  it("6時間たっていない提案は選ばない", () => {
    expect(isSelectableProposal(proposal([], 5), NOW)).toBe(false);
  });
  it("古い Issue でも、loop:proposal を付けてから6時間たつまでは選ばない", () => {
    expect(
      isSelectableProposal(
        { ...proposal([], 48), proposedAt: hoursAgo(5) },
        NOW,
      ),
    ).toBe(false);
    expect(
      isSelectableProposal(
        { ...proposal([], 48), proposedAt: hoursAgo(7) },
        NOW,
      ),
    ).toBe(true);
  });
  it("loop:ready・loop:skip・needs-human・blocked が付いた提案は選ばない", () => {
    for (const label of ["loop:ready", "loop:skip", "needs-human", "blocked"]) {
      expect(isSelectableProposal(proposal([label], 10), NOW)).toBe(false);
    }
  });
  it("オーナーの指示待ちで止めた（loop:hold）提案は選ばない", () => {
    expect(isSelectableProposal(proposal(["loop:hold"], 10), NOW)).toBe(false);
  });
});

describe("lastLog: 記録 Issue のうち、ループのアカウントが書いた最新の記録だけを読む", () => {
  it("他の人のコメントと sha の無いコメントを飛ばす", () => {
    expect(
      lastLog(
        [
          { author: ACTOR, body: `sha: ${SHA}\n巡回`, createdAt: hoursAgo(5) },
          {
            author: "someone",
            body: `sha: ${"f".repeat(40)}`,
            createdAt: hoursAgo(2),
          },
          { author: ACTOR, body: "メモ", createdAt: hoursAgo(1) },
        ],
        ACTOR,
      ),
    ).toEqual({ sha: SHA, at: hoursAgo(5) });
  });
});

describe("CLI: automation が一時ファイルの symlink 経由で起動しても判定する", () => {
  it("知らないループ名なら使い方を出して exit 2 で終わる（判定せずに exit 0 しない）", () => {
    const dir = mkdtempSync(join(tmpdir(), "ib-precheck-"));
    const link = join(dir, "precheck.mts");
    symlinkSync(resolve("scripts/loop/precheck.mts"), link);
    const r = spawnSync(process.execPath, ["--no-warnings", link, "unknown"], {
      encoding: "utf8",
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("usage");
  });
});

describe("起こす理由に対象の番号を含め、周回が探し直さずに使え、後で何のために起きたかを集計できる", () => {
  const build: BuildState = {
    stopped: false,
    developRed: false,
    openLoopPrs: 0,
    maxOpenLoopPrs: 2,
    ready: 0,
    stalledPrs: 0,
  };
  it("build は止まっている PR と拾える bead の番号を、流す順に出す", () => {
    expect(
      decideBuild({ ...build, stalledPrs: 2, stalledPrNumbers: [12, 34] })
        .reason,
    ).toBe("止まっている PR が 2 本（先に流す：#12, #34）");
    expect(
      decideBuild({ ...build, ready: 2, readyNumbers: [56, 78] }).reason,
    ).toBe("拾える bead が 2 件（#56, #78）");
  });
  it("番号は5件までにして1行に収める", () => {
    expect(
      decideBuild({ ...build, ready: 7, readyNumbers: [1, 2, 3, 4, 5, 6, 7] })
        .reason,
    ).toBe("拾える bead が 7 件（#1, #2, #3, #4, #5 ほか2件）");
  });
  it("replan は、待ち行列が足りていても、取り込む人の Issue があれば番号を出して起こす", () => {
    const d = decideReplan({
      stopped: false,
      ready: 5,
      blocked: 0,
      intake: 2,
      intakeNumbers: [10, 11],
    });
    expect(d).toEqual({
      run: true,
      reason: "取り込む人の Issue が 2 件（#10, #11）",
    });
  });
  it("replan は blocked と選べる提案の番号を出す", () => {
    expect(
      decideReplan({
        stopped: false,
        ready: 5,
        blocked: 3,
        blockedNumbers: [7, 8, 9],
      }).reason,
    ).toBe("blocked が 3 件（#7, #8, #9）");
    expect(
      decideReplan({
        stopped: false,
        ready: 5,
        blocked: 0,
        proposals: 1,
        proposalNumbers: [42],
      }).reason,
    ).toBe("選べる提案が 1 件（#42）");
  });
  it("mend は失敗した run を出す", () => {
    expect(
      decideMend({
        stopped: false,
        developRed: true,
        failedRun: "ci.yml run 123 / abc1234",
      }).reason,
    ).toBe("develop の CI が赤（ci.yml run 123 / abc1234）");
  });
  it("patrol は歩く変更の範囲を出す", () => {
    expect(decidePatrol(state()).reason).toBe(
      `画面・境界の変更 1 件（${SHA.slice(0, 7)}..develop）`,
    );
  });
});

describe("beads：AI 同士の仕事の列（ADR 0043）を build が拾う", () => {
  const bead = (id: string, priority: number, h: number, over = {}) => ({
    id,
    title: `bead ${id}`,
    status: "open",
    priority,
    labels: [] as string[],
    created_at: hoursAgo(h),
    ...over,
  });
  const pick = (over: Partial<Parameters<typeof pickNext>[0]> = {}) =>
    pickNext({ prs: [], actor: ACTOR, now: NOW, ...over });

  it("止める印（hold・needs-human・skip）の付いた bead と、open でない bead は拾わない", () => {
    expect(isReadyBead(bead("ib-a", 2, 1))).toBe(true);
    for (const l of ["hold", "needs-human", "skip"])
      expect(isReadyBead(bead("ib-a", 2, 1, { labels: [l] }))).toBe(false);
    expect(isReadyBead(bead("ib-a", 2, 1, { status: "in_progress" }))).toBe(
      false,
    );
  });

  it("bead を優先度 → 古い順で1件返す", () => {
    const beads = [
      bead("ib-old", 2, 50),
      bead("ib-p1", 1, 1),
      bead("ib-p0", 0, 0.1),
    ];
    expect(pick({ beads })).toMatchObject({ kind: "bead", id: "ib-p0" });
    expect(
      pick({ beads: [bead("ib-new", 2, 1), bead("ib-old", 2, 3)] }),
    ).toMatchObject({ id: "ib-old" });
    expect(pick({ beads, skip: ["ib-p0"] })).toMatchObject({ id: "ib-p1" });
    expect(pick({ beads: [] }).kind).toBe("none");
  });

  it("claim の引数が bead の ID か Issue の番号かを見分ける", () => {
    expect(isBeadId("ib-j5p")).toBe(true);
    expect(isBeadId("ib-a1b2.3")).toBe(true);
    expect(isBeadId("1828")).toBe(false);
    expect(isBeadId("ib")).toBe(false);
  });

  it("bd が「すでにほかの周回が持っている」と断ったら、その持ち主を返す", () => {
    expect(
      beadClaimHolder(
        "Error updating ib-p4r: issue already claimed by ib build / wt-1\n",
      ),
    ).toBe("ib build / wt-1");
    expect(beadClaimHolder("Error: database is locked")).toBeUndefined();
  });

  it("起こす理由に bead の ID も含める", () => {
    expect(
      decideBuild({
        stopped: false,
        developRed: false,
        openLoopPrs: 0,
        maxOpenLoopPrs: 2,
        ready: 2,
        readyNumbers: [12, "ib-p0"],
        stalledPrs: 0,
      }).reason,
    ).toBe("拾える bead が 2 件（#12, ib-p0）");
  });
});

describe("bd の失敗でループを止めない：beads を読めなければ、止まっている PR だけを見て続ける", () => {
  const warns: string[] = [];
  const warn = (m: string) => warns.push(m);
  it("ロック・タイムアウト・壊れた JSON は空の列として読み、標準エラーに1行出す", () => {
    warns.length = 0;
    const locked = () => {
      throw Object.assign(new Error("Command failed"), {
        stderr: "Error: database is locked\n",
      });
    };
    expect(readBdJson(locked, warn)).toEqual([]);
    expect(readBdJson(() => "{壊れた", warn)).toEqual([]);
    expect(warns).toHaveLength(2);
    expect(warns.every((m) => !m.includes("\n"))).toBe(true);
  });
  it("読めたら中身を返し、何も出さない", () => {
    warns.length = 0;
    expect(readBdJson(() => '[{"id":"ib-a"}]', warn)).toEqual([{ id: "ib-a" }]);
    expect(readBdJson(() => undefined, warn)).toEqual([]);
    expect(warns).toEqual([]);
  });
  it("取り込みのように二重を避けたい読みでは、失敗を空と区別する", () => {
    warns.length = 0;
    expect(
      tryReadBdJson(() => {
        throw new Error("timeout");
      }, warn),
    ).toBeUndefined();
    expect(tryReadBdJson(() => "{}", warn)).toBeUndefined();
    expect(tryReadBdJson(() => undefined, warn)).toEqual([]);
  });
  it("claim が失敗したら、取れなかったとして返す（安全側）", () => {
    warns.length = 0;
    const fail = (stderr: string) => () => {
      throw Object.assign(new Error("Command failed"), { stderr });
    };
    expect(
      claimBeadWith(fail("issue already claimed by ib build / a"), "me", warn),
    ).toEqual({ claimed: false, holder: "ib build / a" });
    expect(claimBeadWith(fail("database is locked"), "me", warn)).toEqual({
      claimed: false,
      holder: null,
    });
    expect(claimBeadWith(() => undefined, "me", warn)).toEqual({
      claimed: false,
      holder: null,
    });
    expect(claimBeadWith(() => "ok", "me", warn)).toEqual({
      claimed: true,
      holder: "me",
    });
  });
});

describe("syncBeadsBackup: beads の控えを公開リポジトリの外へ送る（ADR 0043 の第3段）", () => {
  const fail = (stderr: string) => () => {
    throw Object.assign(new Error("Command failed"), { stderr });
  };
  it("送れたら true。控え先が無い PC では何も出さずに false", () => {
    const warns: string[] = [];
    expect(
      syncBeadsBackup(
        () => "Backup synced",
        (m) => warns.push(m),
      ),
    ).toBe(true);
    expect(
      syncBeadsBackup(
        fail(
          "Error: no backup destination configured. Run 'bd backup init <path>' first",
        ),
        (m) => warns.push(m),
      ),
    ).toBe(false);
    expect(
      syncBeadsBackup(
        () => undefined,
        (m) => warns.push(m),
      ),
    ).toBe(false);
    expect(warns).toEqual([]);
  });
  it("ほかの失敗は標準エラーに1行出し、周回は止めない", () => {
    const warns: string[] = [];
    expect(
      syncBeadsBackup(fail("Error: database is locked\nmore"), (m) =>
        warns.push(m),
      ),
    ).toBe(false);
    expect(warns).toEqual([
      "beads の控えを送れなかった: Error: database is locked",
    ]);
  });
});
