import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import type { PromotionApi } from "./promote-release.mts";
import { gitReleaseDiff, type ReleaseDiffLoader } from "./release-diff.mts";
import {
  BASELINE_COMMIT,
  BASELINE_TIME,
  type GitHubApi,
  githubApi,
  IncompleteDeploymentError,
  inspectDeployment,
  metadataOf,
  nextReleaseTag,
  REPOSITORY,
  ReleasePlan,
  releases,
} from "./release-history.mts";

const Commit = z.string().regex(/^[0-9a-f]{40}$/);
const Ref = z.object({ object: z.object({ sha: Commit }) });
const Run = z.object({
  id: z.number().int().positive(),
  run_attempt: z.number().int().positive(),
  status: z.string(),
  created_at: z.string().optional(),
  updated_at: z.string(),
  head_sha: Commit.optional(),
  conclusion: z.string().nullable().optional(),
  display_title: z.string().optional(),
  html_url: z.string().optional(),
});
type Run = z.infer<typeof Run>;
/** GitHub の同時 100 の制限に余裕を残す数。1 分 900 回の制限は、合計が数百回のうちは届かない。 */
const CONCURRENT_READS = 8;
/** 読み取りを同時に進め、結果は元の順で返す。1 件でも失敗したら残りを始めず、全体を失敗にする。 */
async function readAll<T, R>(
  items: T[],
  read: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = await read(items[index]);
      } catch (error) {
        next = items.length;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENT_READS }, worker));
  return results;
}
const Pull = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullable(),
  merged_at: z.string().nullable(),
  base: z.object({ ref: z.string() }),
});
const File = z.object({
  filename: z.string(),
  status: z.string(),
  patch: z.string().optional(),
});
const SavedPlan = ReleasePlan.extend({
  title: z.string().trim().min(1).max(120),
});
export type SavedPromotion = {
  commit: string;
  plan: z.infer<typeof SavedPlan>;
  promotionRun?: Run;
};
export type ReleaseSnapshot = {
  status:
    | "ready"
    | "current"
    | "running"
    | "retry-record"
    | "deployment-failed";
  previousCommit: string;
  previousTag: string | null;
  candidate: string;
  releaseHead: string;
  tagCandidate: string;
  prs: z.infer<typeof Pull>[];
  files: z.infer<typeof File>[];
  commits: { sha: string; message: string }[];
  run?: Run;
  /** ジョブが始まらないまま残った実行（待たずに次のリリースへ進む。中身は状況の説明用）。 */
  abandonedRuns?: Run[];
  // gate（品質ゲート・便の前の browser）で止まり、本番を変えなかった直近の Deploy。
  // その後 develop が進んでいれば次の便を止めないので、何が止まったかをここに残す。
  stoppedBeforeProduction?: Run;
  // 本番を変えた可能性がある失敗（deploy-api 以降で落ちた Deploy）のうち、その run を本文で名指しした
  // PR が失敗の commit の後に develop へ入り、候補の CI が緑だったもの。次の便を止めなかった理由を残す。
  fixedAfterProduction?: { run: Run; prs: number[] }[];
  savedPlan?: SavedPromotion;
  previousPromotion?: SavedPromotion;
};
async function workflowRuns(workflow: string, api: GitHubApi): Promise<Run[]> {
  const runs: Run[] = [];
  for (let page = 1; ; page++) {
    const batch = z
      .object({ workflow_runs: z.array(Run) })
      .parse(
        await api(
          "GET",
          `/actions/workflows/${workflow}/runs?branch=${workflow === "deploy.yml" ? "release" : "develop"}&per_page=100&page=${page}`,
        ),
      ).workflow_runs;
    runs.push(...batch.filter((run) => run.updated_at > BASELINE_TIME));
    if (batch.length < 100) return runs;
  }
}
/**
 * どの試行でも deploy-api（D1 migration と API の公開）が動かなかった Deploy は、本番を変えていない。
 * gate や便の前の browser で止まったものがこれに当たる。読めないときは本番を変えた側に倒す。
 */
async function neverReachedProduction(
  run: Run,
  api: GitHubApi,
): Promise<boolean> {
  const Jobs = z.object({
    total_count: z.number(),
    jobs: z.array(
      z.object({ name: z.string(), conclusion: z.string().nullable() }),
    ),
  });
  for (let attempt = 1; attempt <= run.run_attempt; attempt++) {
    const { total_count, jobs } = Jobs.parse(
      await api(
        "GET",
        `/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100&page=1`,
      ),
    );
    if (total_count !== jobs.length) return false;
    const deployApi = jobs.find((job) => job.name === "deploy-api");
    if (deployApi && deployApi.conclusion !== "skipped") return false;
  }
  return true;
}
/**
 * 失敗した時刻（最後の job が終わった時刻）。run の updated_at は、約 100 日後のログの期限切れのように、
 * 実行が終わった後も GitHub が進めるので使わない。job の時刻が読めないときだけ updated_at に倒す。
 */
async function failedAt(run: Run, api: GitHubApi): Promise<string> {
  const { total_count, jobs } = z
    .object({
      total_count: z.number(),
      jobs: z.array(z.object({ completed_at: z.string().nullish() })),
    })
    .parse(
      await api(
        "GET",
        `/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=1`,
      ),
    );
  const times = jobs.flatMap((job) => job.completed_at ?? []).sort();
  return total_count === jobs.length
    ? (times.at(-1) ?? run.updated_at)
    : run.updated_at;
}
const CompareCommit = z.object({
  sha: Commit,
  commit: z.object({ message: z.string() }),
});
/** base から head までの commit を、Compare の 1 ページ 100 件の上限を越えて全部読む。 */
async function compareCommits(base: string, head: string, api: GitHubApi) {
  const comparison = z
    .object({
      status: z.string(),
      total_commits: z.number(),
      commits: z.array(CompareCommit),
      files: z.array(File),
    })
    .parse(await api("GET", `/compare/${base}...${head}?per_page=100`));
  const commits = [...comparison.commits];
  for (let page = 2; commits.length < comparison.total_commits; page++) {
    const batch = z
      .object({ commits: z.array(CompareCommit) })
      .parse(
        await api(
          "GET",
          `/compare/${base}...${head}?per_page=100&page=${page}`,
        ),
      ).commits;
    if (!batch.length) throw new Error("差分commitの取得が不完全です。");
    commits.push(...batch);
  }
  return { ...comparison, commits };
}
/** commit を develop へ入れた PR（マージ済みのものだけ）。 */
async function mergedPulls(
  commits: { sha: string }[],
  api: GitHubApi,
): Promise<z.infer<typeof Pull>[]> {
  const pulls = await readAll(commits, async (commit) => {
    const found: z.infer<typeof Pull>[] = [];
    for (let page = 1; ; page++) {
      const batch = z
        .array(Pull)
        .parse(
          await api(
            "GET",
            `/commits/${commit.sha}/pulls?per_page=100&page=${page}`,
          ),
        );
      found.push(...batch);
      if (batch.length < 100) return found;
    }
  });
  const prs = new Map<number, z.infer<typeof Pull>>();
  for (const pr of pulls.flat())
    if (pr.merged_at && pr.base.ref === "develop") prs.set(pr.number, pr);
  return [...prs.values()].sort((a, b) => a.number - b.number);
}
/**
 * 本番を変えた可能性がある失敗を直した PR。失敗の commit の後に develop へ入り、
 * 本文でこのリポジトリのその run の URL（`github.com/<repo>/actions/runs/<id>`）を書いたものだけを数える。
 * 候補が失敗の commit を含まない（diverged など）ときは、直しが入ったと見なさない。
 */
async function fixesOf(
  run: Run,
  candidate: string,
  api: GitHubApi,
): Promise<number[]> {
  if (!run.head_sha || run.head_sha === candidate) return [];
  const comparison = await compareCommits(run.head_sha, candidate, api);
  if (comparison.status !== "ahead") return [];
  const mention = new RegExp(
    `github\\.com/${REPOSITORY}/actions/runs/${run.id}(?![0-9])`,
  );
  return (await mergedPulls(comparison.commits, api))
    .filter((pr) => pr.body !== null && mention.test(pr.body))
    .map((pr) => pr.number);
}
/** 候補の commit で develop への push の CI が最後まで通ったか。実行中・赤・未実行は通っていない。 */
async function candidateCiPassed(
  candidate: string,
  api: GitHubApi,
): Promise<boolean> {
  const runs = z
    .object({ workflow_runs: z.array(Run) })
    .parse(
      await api(
        "GET",
        `/actions/workflows/ci.yml/runs?branch=develop&event=push&head_sha=${candidate}&per_page=100`,
      ),
    )
    .workflow_runs.filter((run) => run.head_sha === candidate)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return runs[0]?.status === "completed" && runs[0].conclusion === "success";
}
/** queued のままこの時間を過ぎ、ジョブが 1 件も無い実行は、GitHub 側で止まったものとして待たない。 */
export const ABANDONED_RUN_AGE_MS = 2 * 60 * 60 * 1000;
/**
 * GitHub の障害で、ジョブを 1 件も作らないまま queued に残り、取り消しも削除もできない実行がある
 * （2026-12-07 の Promote Release 47899688836）。それを待ち続けると次のリリースを始められない。
 * queued・作成から 2 時間以上・ジョブ 0 件の 3 つがそろったときだけ、止まったものとして扱う。
 * 遅れて動き出しても、同じ concurrency group で直列になり、promote-release は release が
 * 対象より古いときだけ fast-forward するので、同じ版を 2 回出さない。
 */
async function isAbandoned(
  run: Run,
  now: Date,
  api: GitHubApi,
): Promise<boolean> {
  if (run.status !== "queued" || !run.created_at) return false;
  if (now.getTime() - Date.parse(run.created_at) < ABANDONED_RUN_AGE_MS)
    return false;
  const jobs = z
    .object({ total_count: z.number().int().nonnegative() })
    .parse(
      await api(
        "GET",
        `/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=1`,
      ),
    );
  return jobs.total_count === 0;
}
/** runのhead_shaはdispatch入力の対象とは限らない。workflowの対象付きrun-nameだけで関連付ける。 */
async function savedPromotion(
  commit: string,
  promotions: Run[],
  api: GitHubApi,
): Promise<SavedPromotion | undefined> {
  const response = await api(
    "GET",
    `/contents/.github/release-note.json?ref=release-plan-${commit}`,
  );
  if (response === null) return undefined;
  const file = z
    .object({ encoding: z.literal("base64"), content: z.string() })
    .parse(response);
  const plan = SavedPlan.parse(
    JSON.parse(Buffer.from(file.content, "base64").toString("utf8")),
  );
  const latest = promotions
    .filter((run) => run.display_title === `Release candidate: ${commit}`)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const promotionRun =
    latest?.status === "completed" &&
    latest.conclusion &&
    latest.conclusion !== "success"
      ? latest
      : undefined;
  return { commit, plan, ...(promotionRun ? { promotionRun } : {}) };
}
/** 全て読取。会話履歴やローカルファイルを実際の公開状態の根拠にしない。 */
export async function inspectRelease(
  api: GitHubApi,
  now = new Date(),
  loadDiff: ReleaseDiffLoader = gitReleaseDiff,
): Promise<ReleaseSnapshot> {
  const history = await releases(api);
  if (history.some((item) => item.draft || item.prerelease))
    throw new Error("未公開のprod-版を確認してください。");
  const metadata = history
    .map(metadataOf)
    .sort((a, b) => b.deployedAt.localeCompare(a.deployedAt));
  const candidate = Ref.parse(await api("GET", "/git/ref/heads/develop")).object
    .sha;
  const releaseHead = Ref.parse(await api("GET", "/git/ref/heads/release"))
    .object.sha;
  const snapshot: ReleaseSnapshot = {
    status: "ready",
    previousCommit: metadata[0]?.commit ?? BASELINE_COMMIT,
    previousTag: metadata[0]?.tag ?? null,
    candidate,
    releaseHead,
    tagCandidate: nextReleaseTag(
      now.toISOString(),
      history.map((item) => item.tag_name),
    ),
    prs: [],
    files: [],
    commits: [],
  };
  const deployments = await workflowRuns("deploy.yml", api);
  const promotions = await workflowRuns("promote-release.yml", api);
  const records = await workflowRuns("release-history.yml", api);
  const unfinished = [...deployments, ...promotions, ...records].filter(
    (run) => run.status !== "completed",
  );
  const abandonedRuns: Run[] = [];
  for (const run of unfinished) {
    if (!(await isAbandoned(run, now, api)))
      return { ...snapshot, status: "running", run };
    abandonedRuns.push(run);
  }
  if (abandonedRuns.length > 0) snapshot.abandonedRuns = abandonedRuns;
  const unrecorded: Run[] = [];
  let failed: Run | undefined;
  // 過去の Deploy を全部確かめるので、公開が増えるほど件数が増える。読むのは同時、判定は元の順。
  const inspected = await readAll(deployments, (run) =>
    inspectDeployment(run.id, run.run_attempt, api).catch((error: unknown) => {
      if (error instanceof IncompleteDeploymentError) return error;
      throw error;
    }),
  );
  for (const [index, run] of deployments.entries()) {
    try {
      const evidence = inspected[index];
      if (evidence instanceof IncompleteDeploymentError) throw evidence;
      if (evidence.deployedAt <= BASELINE_TIME) continue;
      if (
        !metadata.some(
          (item) =>
            (item.deploymentId ?? item.tag) === evidence.tag &&
            item.commit === evidence.commit &&
            item.deployedAt === evidence.deployedAt,
        )
      )
        unrecorded.push(run);
    } catch (error) {
      if (!(error instanceof IncompleteDeploymentError)) throw error;
      const since = metadata[0]?.deployedAt ?? BASELINE_TIME;
      if (
        !failed &&
        run.updated_at > since &&
        (await failedAt(run, api)) > since
      ) {
        // 同じ commit のままなら同じ失敗を繰り返すので止める。
        if (run.head_sha !== undefined && run.head_sha !== candidate) {
          // 本番を変える前に止まり、その後 develop に直しが入ったなら、次の便で出し直してよい。
          if (await neverReachedProduction(run, api)) {
            snapshot.stoppedBeforeProduction ??= run;
            continue;
          }
          // 本番を変えた可能性がある失敗は、その run を名指しした直しが入り、候補の CI が緑のときだけ
          // 次の便で出し直す。次の便は migration・API・App を候補で全部出し直すので、混ざった版も揃う。
          // 出し直しがまた落ちれば新しい run になり、それを名指しする直しが入るまで止まる。
          const prs = await fixesOf(run, candidate, api);
          if (prs.length && (await candidateCiPassed(candidate, api))) {
            snapshot.fixedAfterProduction = [
              ...(snapshot.fixedAfterProduction ?? []),
              { run, prs },
            ];
            continue;
          }
        }
        failed = run;
      }
    }
  }
  if (unrecorded.length)
    return {
      ...snapshot,
      status: "retry-record",
      run: unrecorded.sort((a, b) =>
        a.updated_at.localeCompare(b.updated_at),
      )[0],
    };
  if (failed) {
    // 止める理由は failed だけ。通した失敗を並べると、止まっているのに直ったように読める。
    const { fixedAfterProduction: _, ...rest } = snapshot;
    return { ...rest, status: "deployment-failed", run: failed };
  }
  if (candidate === snapshot.previousCommit)
    return { ...snapshot, status: "current" };
  snapshot.savedPlan = await savedPromotion(candidate, promotions, api);
  if (releaseHead !== candidate && releaseHead !== snapshot.previousCommit)
    snapshot.previousPromotion = await savedPromotion(
      releaseHead,
      promotions,
      api,
    );
  const comparison = await compareCommits(
    snapshot.previousCommit,
    candidate,
    api,
  );
  if (comparison.status !== "ahead")
    throw new Error(`前回の本番から候補へ進めません（${comparison.status}）。`);
  // Compareの300件上限に達したら、固定commit間の全差分へ切り替える。
  const files =
    comparison.files.length >= 300
      ? z.array(File).parse(await loadDiff(snapshot.previousCommit, candidate))
      : comparison.files;
  const { commits } = comparison;
  const prs = await mergedPulls(commits, api);
  return {
    ...snapshot,
    prs,
    files,
    commits: commits.map((item) => ({
      sha: item.sha,
      message: item.commit.message,
    })),
  };
}
const Draft = z.object({
  snapshot: z.object({
    status: z.literal("ready"),
    candidate: Commit,
    previousCommit: Commit,
    releaseHead: Commit,
  }),
  plan: ReleasePlan.extend({ title: z.string().trim().min(1).max(120) }),
});
function validateDraft(
  input: unknown,
  current: ReleaseSnapshot,
): z.infer<typeof Draft> {
  const draft = Draft.parse(input);
  if (
    current.status !== "ready" ||
    draft.snapshot.candidate !== current.candidate ||
    draft.snapshot.previousCommit !== current.previousCommit ||
    draft.snapshot.releaseHead !== current.releaseHead ||
    draft.plan.previousCommit !== current.previousCommit ||
    draft.plan.mode !== "release"
  )
    throw new Error(
      "公開候補または本番状態が変わりました。statusから再提示してください。",
    );
  if (
    current.savedPlan &&
    JSON.stringify(draft.plan) !== JSON.stringify(current.savedPlan.plan)
  )
    throw new Error(
      "同じ候補の保存済み説明が異なります。保存内容を再提示してください。",
    );
  const prs = new Set(current.prs.map((pr) => pr.number));
  if (
    draft.plan.changes.some((change) => change.prs.some((pr) => !prs.has(pr)))
  )
    throw new Error("公開差分にないPRは指定できません。");
  return draft;
}
/** 自然言語のeditはSkillが説明だけに反映。対象・比較元は再取得して固定する。 */
export async function executeRelease(
  input: unknown,
  consent: string,
  api: GitHubApi,
): Promise<void> {
  if (consent !== "release")
    throw new Error("内容提示後の公開意思が必要です。");
  const current = await inspectRelease(api);
  const draft = validateDraft(input, current);
  await api("POST", "/actions/workflows/promote-release.yml/dispatches", {
    ref: "develop",
    inputs: {
      expected_sha: current.candidate,
      note_json: JSON.stringify(draft.plan),
    },
  });
}
export async function retryRecord(api: GitHubApi): Promise<void> {
  const current = await inspectRelease(api);
  if (current.status !== "retry-record" || !current.run)
    throw new Error(
      "記録だけの回復対象がありません。statusを確認してください。",
    );
  await api("POST", "/actions/workflows/release-history.yml/dispatches", {
    ref: "develop",
    inputs: {
      run_id: String(current.run.id),
      attempt: String(current.run.run_attempt),
    },
  });
}
/** 共通Actionsキュー内で再検証し、説明を不変のGit参照に保存してから公開する。 */
export async function promoteApproved(
  expectedSha: string,
  input: unknown,
  api: PromotionApi,
): Promise<void> {
  Commit.parse(expectedSha);
  const plan = ReleasePlan.extend({
    title: z.string().trim().min(1).max(120),
  }).parse(input);
  // 実行中のこのPromoteは無視する。他のDeploy/Promoteは共通キューが直列化する。
  const readApi: GitHubApi = async (method, path, data) => {
    if (path.startsWith("/actions/workflows/promote-release.yml/runs?"))
      return { workflow_runs: [] };
    return api(method, path, data);
  };
  const state = await inspectRelease(readApi);
  validateDraft(
    { snapshot: { ...state, candidate: expectedSha }, plan },
    state,
  );
  const compare = z
    .object({ status: z.string(), base_commit: z.object({ sha: Commit }) })
    .parse(await api("GET", `/compare/release...${expectedSha}`));
  if (
    !["ahead", "identical"].includes(compare.status) ||
    compare.base_commit.sha !== state.releaseHead
  )
    throw new Error("releaseをfast-forwardできません。");
  const saved = await api(
    "GET",
    `/contents/.github/release-note.json?ref=release-plan-${expectedSha}`,
  );
  if (saved) {
    const file = z
      .object({ content: z.string(), encoding: z.literal("base64") })
      .parse(saved);
    if (
      JSON.stringify(
        ReleasePlan.parse(
          JSON.parse(Buffer.from(file.content, "base64").toString("utf8")),
        ),
      ) !== JSON.stringify(plan)
    )
      throw new Error(
        "同じ候補の保存済み説明が異なります。保存内容を確認してください。",
      );
  } else {
    const tree = z.object({ sha: Commit }).parse(
      await api("POST", "/git/trees", {
        tree: [
          {
            path: ".github/release-note.json",
            mode: "100644",
            type: "blob",
            content: JSON.stringify(plan),
          },
        ],
      }),
    );
    const commit = z.object({ sha: Commit }).parse(
      await api("POST", "/git/commits", {
        message: `Release plan for ${expectedSha}`,
        tree: tree.sha,
        parents: [expectedSha],
      }),
    );
    await api("POST", "/git/refs", {
      ref: `refs/tags/release-plan-${expectedSha}`,
      sha: commit.sha,
    });
  }
  const fresh = Ref.parse(await api("GET", "/git/ref/heads/develop")).object
    .sha;
  if (fresh !== expectedSha)
    throw new Error("developが更新されました。再提示してください。");
  if (state.releaseHead !== expectedSha)
    await api("PATCH", "/git/refs/heads/release", {
      sha: expectedSha,
      force: false,
    });
  await api("POST", "/actions/workflows/deploy.yml/dispatches", {
    ref: "release",
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [command, file, ...rest] = process.argv.slice(2);
    if (command === "status" && !rest.length) {
      const state = await inspectRelease(githubApi);
      const json = JSON.stringify(state, null, 2);
      if (file) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${json}\n`);
      }
      console.log(json);
    } else if (
      command === "release" &&
      file &&
      rest.length === 1 &&
      rest[0] === "--confirm"
    ) {
      await executeRelease(
        JSON.parse(readFileSync(file, "utf8")),
        "release",
        githubApi,
      );
      console.log(
        "Promote Releaseを起動しました。statusで完了まで状態を確認してください。",
      );
    } else if (
      command === "retry-record" &&
      file === "--confirm" &&
      !rest.length
    ) {
      await retryRecord(githubApi);
      console.log("記録だけの回復を起動しました。statusで確認してください。");
    } else
      throw new Error(
        "Usage: release:operator -- status [snapshot.json] | release <draft.json> --confirm | retry-record --confirm",
      );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
