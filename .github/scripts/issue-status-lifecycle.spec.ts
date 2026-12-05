import { describe, expect, it, vi } from "vitest";
import { syncIssueProjectStatus } from "./sync-issue-project-status.js";

function fixture({
  status = "着手可能",
  type = "Task",
  permission = "write",
} = {}) {
  const state = {
    status,
    stamp: "2026-09-20T00:00:00Z",
    changes: [] as string[],
    type,
    children: 0,
    archived: false,
    issueState: "OPEN",
    stateReason: "COMPLETED" as string | null,
    assignees: ["alice"],
  };
  const pr = {
    number: 50,
    state: "open",
    draft: true,
    body: "<!-- issue-ref:42 -->\nRefs #42",
    head: {
      ref: "feature/42-work",
      repo: { full_name: "engineer-first/idea-boost" },
    },
    base: { ref: "develop" },
    requested_reviewers: [{ login: "bob" }],
    requested_teams: [],
    merged: false,
  };
  const item = () => ({
    id: "item",
    project: { id: "project" },
    isArchived: state.archived,
    fieldValueByName: { name: state.status, updatedAt: state.stamp },
  });
  const github = {
    rest: {
      repos: {
        getCollaboratorPermissionLevel: vi
          .fn()
          .mockResolvedValue({ data: { permission } }),
      },
    },
    graphql: vi.fn(async (query: string, vars: Record<string, unknown>) => {
      if (query.includes("IssueStatusProject"))
        return {
          organization: {
            projectV2: {
              id: "project",
              fields: {
                nodes: [
                  {
                    id: "status",
                    name: "Status",
                    options: [
                      "未整理",
                      "壁打ち中",
                      "着手可能",
                      "作業中",
                      "レビュー中",
                      "完了",
                      "見送り",
                    ].map((name) => ({ id: name, name })),
                  },
                ],
              },
            },
          },
        };
      if (query.includes("IssueStatusContext"))
        return {
          repository: {
            issue: {
              id: "issue",
              number: 42,
              state: state.issueState,
              stateReason: state.stateReason,
              assignees: { nodes: state.assignees.map((login) => ({ login })) },
              projectItems: { nodes: [item()] },
            },
          },
        };
      if (query.includes("UpdateIssueStatus")) {
        state.status = String(vars.optionId);
        state.stamp = `stamp-${state.changes.length + 1}`;
        state.changes.push(state.status);
        return { updateProjectV2ItemFieldValue: { projectV2Item: item() } };
      }
      throw new Error(`Unexpected query: ${query}`);
    }),
  };
  const fire = (action: string, extra: Record<string, unknown> = {}) =>
    syncIssueProjectStatus({
      github,
      core: { info: vi.fn() },
      context: {
        repo: { owner: "engineer-first", repo: "idea-boost" },
        payload: {
          action,
          sender: { login: "alice" },
          repository: { default_branch: "develop" },
          ...(action === "assigned"
            ? { issue: { number: 42 }, assignee: { login: "alice" } }
            : {
                pull_request: structuredClone(pr),
                requested_reviewer: { login: "bob" },
              }),
          ...extra,
        },
      },
    });
  return { state, pr, github, fire };
}

describe("Issue 状態の操作連携", () => {
  it.each([
    "opened",
    "review_requested",
    "ready_for_review",
    "converted_to_draft",
    "closed",
  ])("PRの %s ではIssueの状態を変えない", async (action) => {
    const f = fixture({ status: "着手可能", permission: "admin" });
    f.pr.draft = action === "opened" || action === "converted_to_draft";
    f.pr.merged = action === "closed";
    f.state.issueState = action === "closed" ? "CLOSED" : "OPEN";
    expect(await f.fire(action)).toEqual({
      updated: false,
      reason: "unsupported-event",
    });
    expect(f.state.changes).toEqual([]);
  });
  it.each(["Task", "Bug", "PBI", "相談・要望"])(
    "%s の未整理への担当者追加で壁打ち中にし、再実行では更新しない",
    async (type) => {
      const f = fixture({ type, status: "未整理" });
      f.state.children = 2;
      expect(
        (await f.fire("assigned", { sender: { login: "bob" } })).updated,
      ).toBe(true);
      await f.fire("assigned");
      expect(f.state.changes).toEqual(["壁打ち中"]);
    },
  );
  it("割当て解除後の遅延イベントでは更新しない", async () => {
    const f = fixture({ status: "未整理" });
    f.state.assignees = [];
    await f.fire("assigned");
    expect(f.state.changes).toEqual([]);
  });
  it.each(["壁打ち中", "着手可能", "作業中", "レビュー中", "完了", "見送り"])(
    "担当者追加は %s を上書きしない",
    async (status) => {
      const f = fixture({ status });
      await f.fire("assigned");
      expect(f.state.changes).toEqual([]);
    },
  );
  it("Issue closeで種類や子の有無によらず完了にし、再実行では更新しない", async () => {
    const f = fixture({ type: "PBI", status: "壁打ち中" });
    f.state.issueState = "CLOSED";
    f.state.children = 2;
    const event = { issue: { number: 42 }, pull_request: undefined };
    expect((await f.fire("closed", event)).updated).toBe(true);
    await f.fire("closed", event);
    expect(f.state.changes).toEqual(["完了"]);
  });
  it("更新直前にclose理由が変わったら最新の理由で見送りにする", async () => {
    const f = fixture({ status: "作業中" });
    f.state.issueState = "CLOSED";
    const original = f.github.graphql.getMockImplementation();
    let reads = 0;
    f.github.graphql.mockImplementation(async (query, vars) => {
      if (query.includes("IssueStatusContext") && ++reads === 2)
        f.state.stateReason = "NOT_PLANNED";
      return original?.(query, vars);
    });
    await f.fire("closed", { issue: { number: 42 }, pull_request: undefined });
    expect(f.state.changes).toEqual(["見送り"]);
  });
  it("close後にreopenされたIssueは遅延イベントで完了にしない", async () => {
    const f = fixture({ status: "作業中" });
    await f.fire("closed", { issue: { number: 42 }, pull_request: undefined });
    expect(f.state.changes).toEqual([]);
  });
  it.each(["NOT_PLANNED", "DUPLICATE"])(
    "close理由 %s は完了を見送りへ同期する",
    async (stateReason) => {
      const f = fixture({ status: "完了" });
      f.state.issueState = "CLOSED";
      f.state.stateReason = stateReason;
      const event = { issue: { number: 42 }, pull_request: undefined };
      await f.fire("closed", event);
      await f.fire("closed", event);
      expect(f.state.changes).toEqual(["見送り"]);
    },
  );
  it("close理由が不明なら完了・見送りを推測しない", async () => {
    const f = fixture();
    f.state.issueState = "CLOSED";
    f.state.stateReason = null;
    await f.fire("closed", { issue: { number: 42 }, pull_request: undefined });
    expect(f.state.changes).toEqual([]);
  });
  it.each(["完了", "見送り", "壁打ち中"])(
    "%s のIssueをreopenすると着手可能にし、重複実行では更新しない",
    async (status) => {
      const f = fixture({ status });
      f.state.stateReason = "REOPENED";
      const event = { issue: { number: 42 }, pull_request: undefined };
      await f.fire("reopened", event);
      await f.fire("reopened", event);
      expect(f.state.changes).toEqual(["着手可能"]);
    },
  );
  it("reopen後にcloseされたIssueは遅延イベントで戻さない", async () => {
    const f = fixture({ status: "完了" });
    f.state.issueState = "CLOSED";
    await f.fire("reopened", {
      issue: { number: 42 },
      pull_request: undefined,
    });
    expect(f.state.changes).toEqual([]);
  });
  it("Projectの自動closeやIssue作者のcloseも最新のclose理由で同期する", async () => {
    const f = fixture({ permission: "read", status: "作業中" });
    f.state.issueState = "CLOSED";
    await f.fire("closed", { issue: { number: 42 }, pull_request: undefined });
    expect(f.state.changes).toEqual(["完了"]);
  });
  it("権限不足・閉じたIssue・アーカイブでは担当者追加で更新しない", async () => {
    const denied = fixture({ permission: "read", status: "未整理" });
    await denied.fire("assigned");
    expect(denied.state.changes).toEqual([]);
    for (const property of [{ issueState: "CLOSED" }, { archived: true }]) {
      const f = fixture({ status: "未整理" });
      Object.assign(f.state, property);
      await f.fire("assigned");
      expect(f.state.changes).toEqual([]);
    }
  });
  it("更新直前に状態が変わっていたら手動変更を優先する", async () => {
    const f = fixture({ status: "未整理" });
    const original = f.github.graphql.getMockImplementation();
    let reads = 0;
    f.github.graphql.mockImplementation(async (query, vars) => {
      if (query.includes("IssueStatusContext") && ++reads === 2) {
        f.state.status = "壁打ち中";
        f.state.stamp = "manual";
      }
      return original?.(query, vars);
    });
    await f.fire("assigned");
    expect(f.state.changes).toEqual([]);
  });
});
