// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { PromotionApi } from "./promote-release.mts";
import {
  BASELINE_COMMIT,
  type GitHubApi,
  prepareRelease,
} from "./release-history.mts";
import {
  executeRelease,
  inspectRelease,
  promoteApproved,
  retryRecord,
} from "./release-operator.mts";

const sha = "a".repeat(40);
function server() {
  const state = { sha, runs: [] as Record<string, unknown>[] };
  const api = vi.fn<GitHubApi>(async (method, path) => {
    if (method === "POST") return null;
    if (
      path.startsWith("/contents/.github/release-note.json?ref=release-plan-")
    )
      return null;
    if (path.startsWith("/releases?")) return [];
    if (path.startsWith("/actions/workflows/"))
      return { workflow_runs: state.runs };
    if (path === "/git/ref/heads/develop")
      return { object: { sha: state.sha } };
    if (path === "/git/ref/heads/release")
      return { object: { sha: BASELINE_COMMIT } };
    if (path.startsWith("/compare/"))
      return {
        status: "ahead",
        total_commits: 1,
        commits: [{ sha, commit: { message: "付箋保存を修正" } }],
        files: [
          {
            filename: "features/notes/save.ts",
            status: "modified",
            patch: "fix save",
          },
        ],
      };
    if (path.startsWith(`/commits/${sha}/pulls`))
      return [
        {
          number: 370,
          title: "付箋保存",
          body: "保存に失敗する問題を修正",
          merged_at: "2026-09-26T03:00:00Z",
          base: { ref: "develop" },
        },
      ];
    throw new Error(`Unexpected ${path}`);
  });
  return { state, api };
}
describe("releaseオペレーター", () => {
  it("開始は読取だけで比較元・候補・関連PR・差分を集める", async () => {
    const { api } = server();
    const load = vi.fn();
    const result = await inspectRelease(api, new Date(), load);
    expect(load).not.toHaveBeenCalled();
    expect(result.status).toBe("ready");
    expect(result.candidate).toBe(sha);
    expect(result.previousCommit).toBe(BASELINE_COMMIT);
    expect(result.prs[0].number).toBe(370);
    expect(result.files[0].filename).toBe("features/notes/save.ts");
    expect(api.mock.calls.every(([method]) => method === "GET")).toBe(true);
  });
  it("公開意思がないと書き込まず、同意後も更新された候補は拒否する", async () => {
    const { state, api } = server();
    const snapshot = await inspectRelease(api);
    const draft = {
      snapshot,
      plan: {
        title: "付箋の保存を改善",
        previousCommit: BASELINE_COMMIT,
        changes: [
          {
            kind: "修正",
            text: "付箋を保存できない問題を直しました。",
            prs: [370],
          },
        ],
        notices: [],
      },
    };
    await expect(executeRelease(draft, "edit", api)).rejects.toThrow();
    state.sha = "b".repeat(40);
    await expect(executeRelease(draft, "release", api)).rejects.toThrow();
    expect(api.mock.calls.some(([method]) => method === "POST")).toBe(false);
  });
  it("公開同意で通常のPromoteを対象と説明付きで一度起動する", async () => {
    const { api } = server();
    const snapshot = await inspectRelease(api);
    await executeRelease(
      {
        snapshot,
        plan: {
          title: "付箋の保存を改善",
          previousCommit: BASELINE_COMMIT,
          changes: [{ kind: "修正", text: "付箋を保存できます。", prs: [370] }],
          notices: [],
        },
      },
      "release",
      api,
    );
    expect(api.mock.calls.filter(([method]) => method === "POST")).toEqual([
      [
        "POST",
        "/actions/workflows/promote-release.yml/dispatches",
        expect.objectContaining({
          ref: "develop",
          inputs: expect.objectContaining({ expected_sha: sha }),
        }),
      ],
    ]);
  });
});

it("Record Release待機中は再dispatchを促さない", async () => {
  const { api } = server();
  const withRecord: GitHubApi = async (method, path, data) =>
    path.startsWith("/actions/workflows/release-history.yml/runs?")
      ? {
          workflow_runs: [
            {
              id: 900,
              run_attempt: 1,
              status: "queued",
              updated_at: "2026-09-27T03:00:00Z",
            },
          ],
        }
      : api(method, path, data);
  expect((await inspectRelease(withRecord)).status).toBe("running");
});

const plan = {
  title: "付箋の保存を改善",
  previousCommit: BASELINE_COMMIT,
  mode: "release",
  changes: [{ kind: "修正", text: "付箋を保存できます。", prs: [370] }],
  notices: [],
};
function deploymentServer(success: boolean) {
  const { api: base } = server();
  const run = {
    id: 77,
    run_attempt: 2,
    status: "completed",
    updated_at: "2026-09-27T03:00:00Z",
    head_sha: sha,
    path: ".github/workflows/deploy.yml",
    event: "workflow_dispatch",
    head_branch: "release",
  };
  const api = vi.fn<GitHubApi>(async (method, path, data) => {
    if (path.startsWith("/actions/workflows/deploy.yml/runs?"))
      return { workflow_runs: [run] };
    if (path === "/actions/runs/77/attempts/2") return run;
    if (path.includes("/jobs?"))
      return {
        total_count: 4,
        jobs: ["gate", "deploy-api", "deploy-app", "health-check"].map(
          (name) => ({
            name,
            conclusion:
              name === "health-check" && !success ? "failure" : "success",
            completed_at: "2026-09-27T02:50:00Z",
          }),
        ),
      };
    return base(method, path, data);
  });
  return api;
}
it("health未成功は途中失敗、成功した未記録runは自動で記録回復へ送る", async () => {
  const failed = deploymentServer(false);
  expect((await inspectRelease(failed)).status).toBe("deployment-failed");
  await expect(retryRecord(failed)).rejects.toThrow();
  expect(failed.mock.calls.some(([method]) => method === "POST")).toBe(false);
  const succeeded = deploymentServer(true);
  expect((await inspectRelease(succeeded)).status).toBe("retry-record");
  await retryRecord(succeeded);
  expect(succeeded).toHaveBeenLastCalledWith(
    "POST",
    "/actions/workflows/release-history.yml/dispatches",
    { ref: "develop", inputs: { run_id: "77", attempt: "2" } },
  );
});
it("前の公開より前に終わった失敗は、GitHub が run の updated_at を後から進めても数えない", async () => {
  // 約 100 日たった run は、ログの期限切れなどで updated_at だけが進む。
  const base = deploymentServer(false);
  const api: GitHubApi = async (method, path, data) => {
    const response = await base(method, path, data);
    if (!path.includes("/jobs?")) return response;
    const { jobs, ...rest } = response as { jobs: object[] };
    return {
      ...rest,
      jobs: jobs.map((job) => ({
        ...job,
        completed_at: "2026-01-01T00:00:00Z",
      })),
    };
  };
  expect((await inspectRelease(api)).status).toBe("ready");
});
it("読取API障害を新規公開可能と解釈しない", async () => {
  const api = vi.fn<GitHubApi>(async () => {
    throw new Error("HTTP 503");
  });
  await expect(inspectRelease(api)).rejects.toThrow("503");
  expect(api.mock.calls.some(([method]) => method !== "GET")).toBe(false);
});
it("公開dispatchの応答喪失後はGitHubの実行中状態から再開し、二度起動しない", async () => {
  const { api: base } = server();
  let dispatched = false;
  const api = vi.fn<GitHubApi>(async (method, path, data) => {
    if (method === "POST") {
      dispatched = true;
      throw new Error("response lost");
    }
    if (
      dispatched &&
      path.startsWith("/actions/workflows/promote-release.yml/runs?")
    )
      return {
        workflow_runs: [
          {
            id: 88,
            run_attempt: 1,
            status: "queued",
            updated_at: "2026-09-27T03:00:00Z",
          },
        ],
      };
    return base(method, path, data);
  });
  const draft = { snapshot: await inspectRelease(api), plan };
  await expect(executeRelease(draft, "release", api)).rejects.toThrow(
    "response lost",
  );
  expect((await inspectRelease(api)).status).toBe("running");
  await expect(executeRelease(draft, "release", api)).rejects.toThrow();
  expect(api.mock.calls.filter(([method]) => method === "POST")).toHaveLength(
    1,
  );
});
function promotionServer() {
  const { api: base, state: source } = server();
  const state = {
    saved: null as null | { encoding: string; content: string },
    release: BASELINE_COMMIT,
    treeContent: "",
    updates: 0,
    dispatches: 0,
  };
  const api = vi.fn<PromotionApi>(async (method, path, data) => {
    if (
      path.startsWith("/contents/.github/release-note.json?ref=release-plan-")
    )
      return path.endsWith(`release-plan-${sha}`) ? state.saved : null;
    if (path === `/compare/release...${sha}`)
      return {
        status: state.release === sha ? "identical" : "ahead",
        base_commit: { sha: state.release },
      };
    if (path === "/git/ref/heads/release")
      return { object: { sha: state.release } };
    if (path === "/git/trees") {
      if (!data) throw new Error("tree の作成データがありません");
      state.treeContent = String(
        (data.tree as { content: string }[])[0].content,
      );
      return { sha: "c".repeat(40) };
    }
    if (path === "/git/commits") return { sha: "d".repeat(40) };
    if (path === "/git/refs") {
      state.saved = {
        encoding: "base64",
        content: Buffer.from(state.treeContent).toString("base64"),
      };
      return null;
    }
    if (method === "PATCH") {
      state.release = String(data?.sha);
      state.updates++;
      return null;
    }
    if (method === "POST" && path.endsWith("/dispatches")) {
      state.dispatches++;
      return null;
    }
    return base(method, path, data);
  });
  return { api, state, source };
}
it("承認した説明を永続化し、対象コードを変えず公開し、別セッションのDeployが同じ説明を使う", async () => {
  const { api, state } = promotionServer();
  await promoteApproved(sha, plan, api);
  expect(state.release).toBe(sha);
  expect(state.updates).toBe(1);
  expect(state.dispatches).toBe(1);
  expect(
    api.mock.calls.find(([, path]) => path === "/git/commits")?.[2],
  ).toMatchObject({ parents: [sha] });
  expect(api.mock.calls.find(([, path]) => path === "/git/refs")?.[2]).toEqual({
    ref: `refs/tags/release-plan-${sha}`,
    sha: "d".repeat(40),
  });
  expect((await prepareRelease(sha, api)).title).toBe(plan.title);
  await expect(
    promoteApproved(sha, { ...plan, title: "勝手に修正" }, api),
  ).rejects.toThrow("保存済み");
  expect(state.dispatches).toBe(1);
});
it("Actions実行までにdevelopが進んでいたら保存も本番更新もしない", async () => {
  const { api, state, source } = promotionServer();
  source.sha = "b".repeat(40);
  await expect(promoteApproved(sha, plan, api)).rejects.toThrow();
  expect(state.saved).toBeNull();
  expect(state.updates).toBe(0);
  expect(state.dispatches).toBe(0);
});

it("説明保存後のdispatch失敗を別セッションで復元し、同じ説明を確認して再開する", async () => {
  const { api: base, state } = promotionServer();
  let failDispatch = true;
  const failedRun = {
    id: 921,
    run_attempt: 1,
    status: "completed",
    conclusion: "failure",
    updated_at: "2026-09-27T03:00:00Z",
    head_sha: "b".repeat(40),
    display_title: `Release candidate: ${sha}`,
  };
  const api: PromotionApi = async (method, path, data) => {
    if (
      method === "POST" &&
      path === "/actions/workflows/deploy.yml/dispatches" &&
      failDispatch
    )
      throw new Error("dispatch unavailable");
    if (
      state.saved &&
      path.startsWith("/actions/workflows/promote-release.yml/runs?")
    )
      return { workflow_runs: [failedRun] };
    return base(method, path, data);
  };
  await expect(promoteApproved(sha, plan, api)).rejects.toThrow(
    "dispatch unavailable",
  );
  expect(state.release).toBe(sha);
  const snapshot = await inspectRelease(api);
  expect(snapshot.savedPlan).toMatchObject({
    commit: sha,
    plan,
    promotionRun: { id: 921 },
  });
  // 新しいチャットは昔のdraftを使わず、statusから復元した内容を再提示する。
  await expect(
    executeRelease({ snapshot, plan: snapshot.savedPlan?.plan }, "edit", api),
  ).rejects.toThrow();
  await executeRelease(
    { snapshot, plan: snapshot.savedPlan?.plan },
    "release",
    api,
  );
  failDispatch = false;
  await promoteApproved(sha, snapshot.savedPlan?.plan, api);
  expect(state.updates).toBe(1);
  expect(
    base.mock.calls.filter(([, path]) => path === "/git/refs"),
  ).toHaveLength(1);
  expect(
    base.mock.calls.filter(
      ([, path]) => path === "/actions/workflows/deploy.yml/dispatches",
    ),
  ).toHaveLength(1);
});
it("失敗runのhead_shaだけで保存計画と誤って結び付けない", async () => {
  const { api: base, state } = promotionServer();
  await promoteApproved(sha, plan, base);
  const api: GitHubApi = async (method, path, data) => {
    if (path.startsWith("/actions/workflows/promote-release.yml/runs?"))
      return {
        workflow_runs: [
          {
            id: 922,
            run_attempt: 1,
            status: "completed",
            conclusion: "failure",
            updated_at: "2026-09-27T03:00:00Z",
            head_sha: sha,
            display_title: `Release candidate: ${"b".repeat(40)}`,
          },
        ],
      };
    return base(method, path, data);
  };
  expect(state.saved).not.toBeNull();
  const snapshot = await inspectRelease(api);
  expect(snapshot.savedPlan?.plan).toEqual(plan);
  expect(snapshot.savedPlan?.promotionRun).toBeUndefined();
});
it("develop更新後は古い保存説明を新候補へ流用せず、対象付きの前回情報へ分ける", async () => {
  const { api, state, source } = promotionServer();
  await promoteApproved(sha, plan, api);
  source.sha = "b".repeat(40);
  const snapshot = await inspectRelease(api);
  expect(snapshot.candidate).toBe(source.sha);
  expect(snapshot.savedPlan).toBeUndefined();
  expect(snapshot.previousPromotion).toMatchObject({ commit: sha, plan });
  expect(state.release).toBe(sha);
  await expect(
    executeRelease(
      {
        snapshot: { ...snapshot, candidate: sha },
        plan: snapshot.previousPromotion?.plan,
      },
      "release",
      api,
    ),
  ).rejects.toThrow("候補");
});

it("同じ候補の新しいPromoteが成功したら古い失敗runを復旧理由として表示しない", async () => {
  const { api: base } = promotionServer();
  await promoteApproved(sha, plan, base);
  const api: GitHubApi = async (method, path, data) => {
    if (path.startsWith("/actions/workflows/promote-release.yml/runs?"))
      return {
        workflow_runs: [
          {
            id: 924,
            run_attempt: 1,
            status: "completed",
            conclusion: "success",
            updated_at: "2026-09-27T04:00:00Z",
            display_title: `Release candidate: ${sha}`,
          },
          {
            id: 923,
            run_attempt: 1,
            status: "completed",
            conclusion: "failure",
            updated_at: "2026-09-27T03:00:00Z",
            display_title: `Release candidate: ${sha}`,
          },
        ],
      };
    return base(method, path, data);
  };
  expect((await inspectRelease(api)).savedPlan?.promotionRun).toBeUndefined();
});

it("300ファイル以上でもGitの全差分を使い、取得失敗時は公開しない", async () => {
  const { api: base } = server();
  const files = Array.from({ length: 301 }, (_, i) => ({
    filename: `file-${i}.ts`,
    status: "modified",
    patch: `patch-${i}`,
  }));
  const api: GitHubApi = async (method, path, data) => {
    const result = await base(method, path, data);
    return path.startsWith("/compare/")
      ? { ...(result as object), files: files.slice(0, 300) }
      : result;
  };
  const load = vi.fn().mockResolvedValue(files);
  const result = await inspectRelease(api, new Date(), load);
  expect(result.files).toEqual(files);
  expect(result.prs[0].number).toBe(370);
  expect(load).toHaveBeenCalledWith(BASELINE_COMMIT, sha);
  load.mockRejectedValue(new Error("git fetch failed"));
  await expect(inspectRelease(api, new Date(), load)).rejects.toThrow(
    "git fetch failed",
  );
});

describe("ジョブが始まらないまま残った実行", () => {
  const now = new Date("2026-12-08T08:00:00Z");
  function withPromotion(run: Record<string, unknown>, jobs: number) {
    const { api: base } = server();
    return vi.fn<GitHubApi>(async (method, path, data) => {
      if (path.startsWith("/actions/workflows/promote-release.yml/runs?"))
        return { workflow_runs: [{ id: 47, run_attempt: 1, ...run }] };
      if (path.startsWith("/actions/runs/47/attempts/1/jobs"))
        return { total_count: jobs, jobs: [] };
      return base(method, path, data);
    });
  }
  const queued = {
    status: "queued",
    created_at: "2026-12-07T19:13:50Z",
    updated_at: "2026-12-07T19:13:50Z",
  };

  it("queued のままジョブが 0 件で 2 時間以上たった実行は待たず、残骸として示す", async () => {
    const result = await inspectRelease(withPromotion(queued, 0), now);
    expect(result.status).toBe("ready");
    expect(result.abandonedRuns?.map((run) => run.id)).toEqual([47]);
  });
  it("ジョブが 1 件でもある実行は待つ", async () => {
    const result = await inspectRelease(withPromotion(queued, 1), now);
    expect(result.status).toBe("running");
  });
  it("作成から 2 時間たっていない実行は待つ", async () => {
    const result = await inspectRelease(
      withPromotion({ ...queued, created_at: "2026-12-08T06:30:00Z" }, 0),
      now,
    );
    expect(result.status).toBe("running");
  });
  it("進行中の実行は、古くてジョブが無くても待つ", async () => {
    const result = await inspectRelease(
      withPromotion({ ...queued, status: "in_progress" }, 0),
      now,
    );
    expect(result.status).toBe("running");
  });
  it("作成時刻が分からない実行は待つ", async () => {
    const { created_at: _, ...run } = queued;
    const result = await inspectRelease(withPromotion(run, 0), now);
    expect(result.status).toBe("running");
  });
});

// gate（品質ゲート・便の前の browser）で止まり、本番を一度も変えなかった Deploy。
function gateFailureServer(
  headSha: string,
  deployApi: "skipped" | "failure" = "skipped",
) {
  const { api: base } = server();
  const run = {
    id: 88,
    run_attempt: 1,
    status: "completed",
    updated_at: "2026-09-27T03:00:00Z",
    head_sha: headSha,
    path: ".github/workflows/deploy.yml",
    event: "push",
    head_branch: "release",
  };
  return vi.fn<GitHubApi>(async (method, path, data) => {
    if (path.startsWith("/actions/workflows/deploy.yml/runs?"))
      return { workflow_runs: [run] };
    if (path === "/actions/runs/88/attempts/1") return run;
    if (path.includes("/jobs?"))
      return {
        total_count: 5,
        jobs: [
          { name: "gate", conclusion: "success", completed_at: null },
          {
            name: "browser / browser",
            conclusion: "failure",
            completed_at: null,
          },
          { name: "deploy-api", conclusion: deployApi, completed_at: null },
          { name: "deploy-app", conclusion: "skipped", completed_at: null },
          { name: "health-check", conclusion: "skipped", completed_at: null },
        ],
      };
    return base(method, path, data);
  });
}
describe("gate で止まった Deploy と次の便", () => {
  it("本番を変える前に止まり、その後 develop が進んだら、次の便を止めない", async () => {
    const result = await inspectRelease(gateFailureServer("c".repeat(40)));
    expect(result.status).toBe("ready");
    expect(result.stoppedBeforeProduction?.id).toBe(88);
  });
  it("止まった commit のまま develop が進んでいなければ、同じ失敗を出し直さない", async () => {
    expect((await inspectRelease(gateFailureServer(sha))).status).toBe(
      "deployment-failed",
    );
  });
  it("migration・API が動いた失敗は、直しの PR が名指ししなければ、develop が進んでも途中失敗として止める", async () => {
    expect(
      (await inspectRelease(gateFailureServer("c".repeat(40), "failure")))
        .status,
    ).toBe("deployment-failed");
  });
});

// deploy-api まで進んで落ちた Deploy（本番を変えた可能性がある失敗）と、その後に develop へ入った直し。
const failedHead = "c".repeat(40);
const fixCommit = "d".repeat(40);
function productionFailureServer({
  fixBody = "失敗した公開 https://github.com/engineer-first/idea-boost/actions/runs/88 を直す",
  ci = [{ status: "completed", conclusion: "success" }] as {
    status: string;
    conclusion: string | null;
    updated_at?: string;
  }[],
  compareStatus = "ahead",
  headSha = failedHead,
  laterFailure = false,
  laterFixBody = "https://github.com/engineer-first/idea-boost/actions/runs/88 の続き",
}: {
  fixBody?: string | null;
  ci?: { status: string; conclusion: string | null; updated_at?: string }[];
  compareStatus?: string;
  headSha?: string;
  laterFailure?: boolean;
  laterFixBody?: string;
} = {}) {
  const gate = gateFailureServer(headSha, "failure");
  const later = {
    id: 99,
    run_attempt: 1,
    status: "completed",
    updated_at: "2026-09-28T03:00:00Z",
    head_sha: "e".repeat(40),
    path: ".github/workflows/deploy.yml",
    event: "push",
    head_branch: "release",
  };
  return vi.fn<GitHubApi>(async (method, path, data) => {
    if (
      laterFailure &&
      path.startsWith("/actions/workflows/deploy.yml/runs?")
    ) {
      const { workflow_runs } = (await gate(method, path, data)) as {
        workflow_runs: unknown[];
      };
      return { workflow_runs: [later, ...workflow_runs] };
    }
    if (path === "/actions/runs/99/attempts/1") return later;
    if (path.startsWith(`/compare/${later.head_sha}...${sha}`))
      return {
        status: "ahead",
        total_commits: 1,
        commits: [{ sha: "f".repeat(40), commit: { message: "別の直し" } }],
        files: [],
      };
    if (path.startsWith(`/commits/${"f".repeat(40)}/pulls`))
      return [
        {
          number: 2300,
          title: "前の失敗だけを名指しした PR",
          body: laterFixBody,
          merged_at: "2026-09-28T04:00:00Z",
          base: { ref: "develop" },
        },
      ];
    if (path.startsWith("/actions/workflows/ci.yml/runs?")) {
      const query = new URLSearchParams(path.split("?")[1]);
      if (
        query.get("branch") !== "develop" ||
        query.get("event") !== "push" ||
        query.get("head_sha") !== sha
      )
        return { workflow_runs: [] };
      return {
        workflow_runs: ci.map((run, index) => ({
          id: 500 + index,
          run_attempt: 1,
          updated_at: "2026-09-28T02:00:00Z",
          head_sha: sha,
          ...run,
        })),
      };
    }
    if (path.startsWith(`/compare/${headSha}...${sha}`))
      return {
        status: compareStatus,
        total_commits: 1,
        commits: [
          { sha: fixCommit, commit: { message: "経路を設定から外す" } },
        ],
        files: [],
      };
    if (path.startsWith(`/commits/${fixCommit}/pulls`))
      return [
        {
          number: 2212,
          title: "経路を設定から外す",
          body: fixBody,
          merged_at: "2026-09-27T04:00:00Z",
          base: { ref: "develop" },
        },
      ];
    return gate(method, path, data);
  });
}
describe("本番を変えた失敗の後に直しが入った Deploy と次の便", () => {
  it("失敗の run を名指しした PR が失敗の後に develop へ入り、候補の CI が緑なら、次の便を止めない", async () => {
    const result = await inspectRelease(productionFailureServer());
    expect(result.status).toBe("ready");
    expect(result.fixedAfterProduction).toEqual([
      expect.objectContaining({
        run: expect.objectContaining({ id: 88 }),
        prs: [2212],
      }),
    ]);
  });
  it.each([
    [
      "候補の CI が赤",
      { ci: [{ status: "completed", conclusion: "failure" }] },
    ],
    [
      "候補の CI が実行中",
      { ci: [{ status: "in_progress", conclusion: null }] },
    ],
    ["候補の CI が無い", { ci: [] }],
    [
      "候補の CI の最新が赤（前の実行は緑）",
      {
        ci: [
          {
            status: "completed",
            conclusion: "success",
            updated_at: "2026-09-28T01:00:00Z",
          },
          {
            status: "completed",
            conclusion: "failure",
            updated_at: "2026-09-28T02:00:00Z",
          },
        ],
      },
    ],
    [
      "別のリポジトリの同じ番号の run を名指しした",
      { fixBody: "https://github.com/other/repo/actions/runs/88 を直す" },
    ],
    [
      "直しの PR が失敗の run を名指ししない",
      { fixBody: "経路を設定から外す" },
    ],
    ["直しの PR の本文が空", { fixBody: null }],
    [
      "番号が前方一致するだけの別の run",
      {
        fixBody:
          "https://github.com/engineer-first/idea-boost/actions/runs/889 を直す",
      },
    ],
    ["候補が失敗の commit を含まない", { compareStatus: "diverged" }],
    ["失敗の commit のまま develop が進んでいない", { headSha: sha }],
    [
      "直しを出した後の便も本番を変えて落ち、前の失敗だけを名指しした PR が入った",
      { laterFailure: true },
    ],
    [
      "新しい失敗は名指しで直ったが、前の失敗を名指しした PR が無い",
      {
        laterFailure: true,
        fixBody: "経路を設定から外す",
        laterFixBody:
          "https://github.com/engineer-first/idea-boost/actions/runs/99 を直す",
      },
    ],
  ])("%s なら止める", async (_, options) => {
    const result = await inspectRelease(productionFailureServer(options));
    expect(result.status).toBe("deployment-failed");
    expect(result.fixedAfterProduction).toBeUndefined();
  });
  it("Actions の Promote の中でも同じ判定で通り、release を進めて Deploy を起動する", async () => {
    const read = productionFailureServer();
    const api = vi.fn<PromotionApi>(async (method, path, data) => {
      if (method === "POST" && path === "/git/trees")
        return { sha: "1".repeat(40) };
      if (method === "POST" && path === "/git/commits")
        return { sha: "2".repeat(40) };
      if (method === "PATCH" && path === "/git/refs/heads/release") return null;
      if (path === `/compare/release...${sha}`)
        return { status: "ahead", base_commit: { sha: BASELINE_COMMIT } };
      return read(method, path, data);
    });
    await promoteApproved(
      sha,
      {
        title: "経路の直し",
        previousCommit: BASELINE_COMMIT,
        mode: "release",
        changes: [
          {
            kind: "修正",
            text: "公開が途中で止まらないようにしました。",
            prs: [370],
          },
        ],
        notices: [],
      },
      api,
    );
    expect(api).toHaveBeenCalledWith(
      "POST",
      "/actions/workflows/deploy.yml/dispatches",
      { ref: "release" },
    );
  });
});

// 履歴の途中（端でない所）の 1 件だけがおかしいときも、応答の届く順に関係なく見つける。
describe("たくさんの過去の Deploy を同時に確かめる", () => {
  const broken = 1015;
  function historyServer(
    kind: "ok" | "health-failure" | "unrecorded" | "unfinished" | "api-error",
  ) {
    const { api: base } = server();
    const time = (id: number, minute: string) =>
      `2026-10-${String(id - 1000).padStart(2, "0")}T03:${minute}:00Z`;
    // GitHub と同じく新しい順。
    const runs = Array.from({ length: 30 }, (_, i) => 1030 - i).map((id) => ({
      id,
      run_attempt: 1,
      status:
        kind === "unfinished" && id === broken ? "in_progress" : "completed",
      updated_at: time(id, "10"),
      head_sha: "b".repeat(40),
      path: ".github/workflows/deploy.yml",
      event: "push",
      head_branch: "release",
    }));
    // 途中の run が本番を変えて落ち、その後の便は全部 gate で止まった（記録が無い）履歴。
    const recorded = runs.filter(({ id }) =>
      kind === "health-failure"
        ? id < broken
        : !(kind === "unrecorded" && id === broken),
    );
    const reading = { now: 0, max: 0 };
    const api = vi.fn<GitHubApi>(async (method, path, data) => {
      if (path.startsWith("/actions/workflows/deploy.yml/runs?"))
        return { workflow_runs: runs };
      if (path.startsWith("/actions/workflows/")) return { workflow_runs: [] };
      if (path.startsWith("/releases?"))
        return recorded.map(({ id }) => {
          const tag = `prod-actions-${id}-1`;
          const metadata = {
            tag,
            commit: "b".repeat(40),
            previousCommit: BASELINE_COMMIT,
            deployedAt: time(id, "05"),
          };
          return {
            tag_name: tag,
            body: `<!-- release-history ${JSON.stringify(metadata)} -->`,
            draft: false,
            prerelease: false,
            html_url: "https://github.com/engineer-first/idea-boost/releases",
          };
        });
      const id = Number(path.match(/^\/actions\/runs\/(\d+)\//)?.[1]);
      if (!id) return base(method, path, data);
      reading.now++;
      reading.max = Math.max(reading.max, reading.now);
      // 新しい run ほど遅く返し、届く順を一覧の順と逆にする。
      await new Promise((resolve) => setTimeout(resolve, (id - 1000) % 7));
      reading.now--;
      if (kind === "api-error" && id === broken) throw new Error("HTTP 502");
      if (!path.includes("/jobs?")) return runs.find((run) => run.id === id);
      return {
        total_count: 4,
        jobs: ["gate", "deploy-api", "deploy-app", "health-check"].map(
          (name) => ({
            name,
            conclusion:
              kind !== "health-failure" || id < broken
                ? "success"
                : id === broken
                  ? name === "health-check"
                    ? "failure"
                    : "success"
                  : name === "gate"
                    ? "failure"
                    : "skipped",
            completed_at: time(id, "05"),
          }),
        ),
      };
    });
    return { api, reading };
  }
  it("全部が記録済みなら通し、run ごとの確認は減らさず、同時に読む数は上限までにする", async () => {
    const { api, reading } = historyServer("ok");
    expect((await inspectRelease(api)).status).toBe("ready");
    const paths = api.mock.calls
      .map(([, path]) => path)
      .filter((path) => path.startsWith("/actions/runs/"));
    expect(paths).toHaveLength(60);
    expect(new Set(paths).size).toBe(60);
    expect(reading.max).toBe(8);
  });
  it("途中の 1 件が本番を変えて落ちていれば、後の便が gate で止まっていても、その run で止める", async () => {
    const result = await inspectRelease(historyServer("health-failure").api);
    expect(result.status).toBe("deployment-failed");
    expect(result.run?.id).toBe(broken);
    expect(result.stoppedBeforeProduction?.id).toBe(1030);
  });
  it("途中の 1 件が記録の欠けなら、その run を記録の回復へ送る", async () => {
    const result = await inspectRelease(historyServer("unrecorded").api);
    expect(result.status).toBe("retry-record");
    expect(result.run?.id).toBe(broken);
  });
  it("途中の 1 件が終わっていなければ、その run を待つ", async () => {
    const result = await inspectRelease(historyServer("unfinished").api);
    expect(result.status).toBe("running");
    expect(result.run?.id).toBe(broken);
  });
  it("途中の 1 件を読めなければ、残りを読まずに全体を失敗にする", async () => {
    const { api } = historyServer("api-error");
    await expect(inspectRelease(api)).rejects.toThrow("HTTP 502");
    const calls = api.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(api.mock.calls.length).toBeLessThanOrEqual(calls + 8);
    expect(calls).toBeLessThan(60);
  });
});
