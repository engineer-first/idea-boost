import { describe, expect, it, vi } from "vitest";
import { syncIssueProjectStatus } from "./sync-issue-project-status.js";

describe("syncIssueProjectStatus", () => {
  const context = {
    repo: { owner: "engineer-first", repo: "idea-boost" },
    payload: {
      action: "assigned",
      sender: { login: "maintainer" },
      assignee: { login: "alice" },
      issue: { number: 42 },
    },
  };

  function makeGithub({ projectError = false } = {}) {
    const graphql = vi.fn(async (query: string) => {
      if (query.includes("IssueStatusProject")) {
        if (projectError)
          throw new Error("Resource not accessible by integration");
        return {
          organization: {
            projectV2: {
              id: "project-3",
              fields: {
                nodes: [
                  {
                    id: "status-field",
                    name: "Status",
                    options: [{ id: "discuss-option", name: "壁打ち中" }],
                  },
                ],
              },
            },
          },
        };
      }
      if (query.includes("IssueStatusContext")) {
        return {
          repository: {
            issue: {
              id: "issue-42",
              number: 42,
              state: "OPEN",
              assignees: { nodes: [{ login: "alice" }] },
              projectItems: {
                nodes: [
                  {
                    id: "project-item-42",
                    isArchived: false,
                    project: { id: "project-3" },
                    fieldValueByName: { name: "未整理", updatedAt: "t0" },
                  },
                ],
              },
            },
          },
        };
      }
      return {
        updateProjectV2ItemFieldValue: {
          projectV2Item: { id: "project-item-42" },
        },
      };
    });
    return {
      graphql,
      rest: {
        repos: {
          getCollaboratorPermissionLevel: vi.fn().mockResolvedValue({
            data: { permission: "write" },
          }),
        },
      },
    };
  }

  it.each(["write", "maintain", "admin"])(
    "権限 %s の担当者追加で未整理のIssueだけを壁打ち中へ更新する",
    async (permission) => {
      const github = makeGithub();
      github.rest.repos.getCollaboratorPermissionLevel.mockResolvedValue({
        data: { permission },
      });

      const result = await syncIssueProjectStatus({
        github,
        context,
        core: { info: vi.fn() },
      });

      expect(result).toEqual({
        updated: true,
        issueNumber: 42,
        from: "未整理",
        to: "壁打ち中",
      });
      expect(
        github.rest.repos.getCollaboratorPermissionLevel,
      ).toHaveBeenCalledWith({
        owner: "engineer-first",
        repo: "idea-boost",
        username: "maintainer",
      });
      expect(github.graphql).toHaveBeenCalledTimes(4);
      expect(github.graphql.mock.calls[3]?.[1]).toEqual({
        projectId: "project-3",
        itemId: "project-item-42",
        fieldId: "status-field",
        optionId: "discuss-option",
      });
    },
  );

  it.each(["read", "none", "triage", undefined])(
    "権限 %s の実行者による担当者追加では Project を更新しない",
    async (permission) => {
      const github = makeGithub();
      github.rest.repos.getCollaboratorPermissionLevel.mockResolvedValue({
        data: { permission },
      });
      const result = await syncIssueProjectStatus({
        github,
        context,
        core: { info: vi.fn() },
      });
      expect(result).toEqual({
        updated: false,
        reason: "actor-not-authorized",
      });
      expect(github.graphql).not.toHaveBeenCalled();
    },
  );

  it("sender 不明時は権限を推測しない", async () => {
    const github = makeGithub();
    const result = await syncIssueProjectStatus({
      github,
      context: {
        ...context,
        payload: { ...context.payload, sender: undefined },
      },
      core: { info: vi.fn() },
    });
    expect(result.updated).toBe(false);
    expect(github.graphql).not.toHaveBeenCalled();
    expect(
      github.rest.repos.getCollaboratorPermissionLevel,
    ).not.toHaveBeenCalled();
  });

  it("権限照会に失敗したら更新せずエラーにする", async () => {
    const github = makeGithub();
    github.rest.repos.getCollaboratorPermissionLevel.mockRejectedValue(
      new Error("permission lookup failed"),
    );
    await expect(
      syncIssueProjectStatus({ github, context, core: { info: vi.fn() } }),
    ).rejects.toThrow("permission lookup failed");
    expect(github.graphql).not.toHaveBeenCalled();
  });

  it("Project権限エラーは成功扱いせず呼び出し元へ返す", async () => {
    const github = makeGithub({ projectError: true });

    await expect(
      syncIssueProjectStatus({ github, context, core: { info: vi.fn() } }),
    ).rejects.toThrow("Resource not accessible by integration");
    expect(github.graphql).toHaveBeenCalledTimes(1);
  });
});
