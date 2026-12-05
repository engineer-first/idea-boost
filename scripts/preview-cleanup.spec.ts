// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const command = vi.hoisted(() => vi.fn());
const inspect = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFileSync: command }));
vi.mock("wrangler", () => ({
  unstable_readConfig: () => ({ d1_databases: [] }),
}));
vi.mock("./preview-resources.mts", () => ({
  createPreviewResources: () => ({ inspect, remove }),
}));

const pulls: Record<number, object> = {
  10: { state: "closed", repo: "engineer-first/idea-boost", labels: [] },
  11: { state: "open", repo: "engineer-first/idea-boost", labels: [] },
  12: { state: "closed", repo: "outsider/fork", labels: [] },
  13: { state: "closed", repo: "engineer-first/idea-boost", labels: [] },
};
let argv: string[];
const logs: string[] = [];
beforeEach(() => {
  vi.resetModules();
  inspect.mockReset();
  remove.mockReset();
  logs.length = 0;
  argv = process.argv;
  process.argv = ["node", "preview-control.mts", "cleanup"];
  command.mockImplementation((_binary: string, args: string[]) => {
    const number = Number(/pulls\/(\d+)$/.exec(args[1])?.[1]);
    const pr = pulls[number] as {
      state: string;
      repo: string;
      labels: object[];
    };
    return JSON.stringify({
      number,
      state: pr.state,
      labels: pr.labels,
      head: { sha: "a".repeat(40), repo: { full_name: pr.repo } },
    });
  });
  inspect.mockImplementation(async (number: number) =>
    number === 13
      ? { preview: null, database: null }
      : {
          preview: `idea-boost-preview-app/pr-${number}`,
          database: `idea-boost-preview-pr-${number}-lobby`,
        },
  );
  vi.spyOn(console, "log").mockImplementation((line: string) => {
    logs.push(line);
  });
  for (const [key, value] of Object.entries({
    PREVIEW_CLEANUP_NUMBERS: "10 11 12 13",
    CLOUDFLARE_API_TOKEN: "fake-management-secret",
    CLOUDFLARE_ACCOUNT_ID: "fake-account",
    PREVIEW_SHARED_D1_ID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("試し実行では、閉じた同じリポジトリのPRに残るPreviewとD1を一覧にするだけで消さない", async () => {
  vi.stubEnv("PREVIEW_CLEANUP_DRY_RUN", "true");
  await import("./preview-control.mts");
  expect(inspect.mock.calls.map(([number]) => number)).toEqual([10, 13]);
  expect(remove).not.toHaveBeenCalled();
  const summary = logs.map((line) => JSON.parse(line));
  expect(summary).toContainEqual({
    number: 10,
    action: "would-remove",
    preview: "idea-boost-preview-app/pr-10",
    database: "idea-boost-preview-pr-10-lobby",
  });
  expect(summary).toContainEqual({ number: 11, action: "skip-open" });
  expect(summary).toContainEqual({ number: 12, action: "skip-other-repo" });
  expect(summary).toContainEqual({ number: 13, action: "nothing-left" });
});
it("実行では、閉じた同じリポジトリのPRに残るものだけを消し、開いているPRには触れない", async () => {
  vi.stubEnv("PREVIEW_CLEANUP_DRY_RUN", "false");
  remove.mockImplementation(
    async (_number: number, stillValid: () => Promise<boolean>) => {
      expect(await stillValid()).toBe(true);
    },
  );
  await import("./preview-control.mts");
  expect(remove.mock.calls.map(([number]) => number)).toEqual([10]);
});
