// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, expect, it } from "vitest";

const paths: string[] = [];
const sha = "b".repeat(40);
afterEach(() => {
  for (const path of paths.splice(0))
    rmSync(path, { recursive: true, force: true });
});
function plan(
  eventSha: string,
  ciStatus = "completed",
  { labels = ["preview"], workflowRun = false, skippedNewer = false } = {},
) {
  const directory = mkdtempSync(resolve(tmpdir(), "preview-plan-test-"));
  paths.push(directory);
  const event = resolve(directory, "event.json");
  const output = resolve(directory, "output");
  const updates = resolve(directory, "updates.jsonl");
  writeFileSync(output, "");
  writeFileSync(updates, "");
  writeFileSync(
    event,
    JSON.stringify(
      workflowRun
        ? {
            action: "completed",
            workflow_run: {
              id: 100,
              run_attempt: 2,
              head_sha: eventSha,
              head_branch: "feature/12-work",
              head_repository: { full_name: "engineer-first/idea-boost" },
              conclusion: ciStatus === "completed" ? "success" : null,
              pull_requests: [{ number: 12 }],
            },
          }
        : {
            action: "synchronize",
            pull_request: {
              number: 12,
              state: "open",
              head: {
                sha: eventSha,
                repo: { full_name: "engineer-first/idea-boost" },
              },
            },
          },
    ),
  );
  writeFileSync(
    resolve(directory, "gh"),
    `#!/usr/bin/env node
const fs = require('node:fs');
const path = process.argv[3];
if (process.argv.includes('--input')) {
  fs.appendFileSync(${JSON.stringify(updates)}, fs.readFileSync(0, 'utf8') + '\\n');
  console.log('{}');
} else if (path.endsWith('/pulls/12')) console.log(JSON.stringify({number:12,state:'open',labels:${JSON.stringify(labels.map((name) => ({ name })))},head:{sha:'${sha}',repo:{full_name:'engineer-first/idea-boost'}}}));
else if (path.includes('/events?')) console.log('[]');
else if (path.includes('/actions/runs?')) console.log(JSON.stringify({workflow_runs:[${skippedNewer ? "{name:'PR Preview Build',id:200,run_attempt:1,status:'completed',conclusion:'skipped'}," : ""}{name:'PR Preview Build',id:100,run_attempt:2,status:'${ciStatus}',conclusion:${ciStatus === "completed" ? "'success'" : "null"}}]}));
else if (path.includes('/comments?')) console.log(JSON.stringify([{id:99,body:'<!-- idea-boost-workers-preview -->\\n状態：疎通確認済み\\nApp commit：${sha}',user:{login:'github-actions[bot]'}}]));
else if (path.includes('/artifacts?')) console.log(JSON.stringify({artifacts:[{id:101,name:'preview-app-${sha}-attempt-1',expired:false}]}));
else throw new Error('Unexpected mock path: '+path);
`,
    { mode: 0o755 },
  );
  execFileSync(
    process.execPath,
    [resolve("scripts/preview-control.mts"), "plan"],
    {
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        GITHUB_EVENT_PATH: event,
        GITHUB_OUTPUT: output,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  return {
    output: readFileSync(output, "utf8"),
    updates: readFileSync(updates, "utf8"),
  };
}

it("古いheadのsynchronizeが後から届いても成功した最新のコメントを消さない", () => {
  const result = plan("a".repeat(40));
  expect(result.updates).toBe("");
  expect(result.output).toBe("");
});
it("同じheadの遅いsynchronizeでも現在CIが成功済みならpendingに戻さない", () => {
  const result = plan(sha);
  expect(result.updates).toBe("");
  expect(result.output).toContain("publish=true");
});
it("現在のCIが再実行中なら成功コメントを更新中へ戻す", () => {
  expect(plan(sha, "in_progress").updates).toContain("品質確認・更新中");
});
it("failed jobsだけの再実行が成功したら同じrunの成功buildのartifactを取得する", () => {
  const result = plan(sha);
  expect(result.output).toContain("ci_attempt=2");
  expect(result.output).toContain("artifact_id=101");
});

it("previewラベルのあるPRはPreview buildの成功後に公開する", () => {
  const result = plan(sha, "completed", { workflowRun: true });
  expect(result.output).toContain("publish=true");
});
it("別のラベルを付けて起動したskippedのbuildは、現在のbuildとみなさない", () => {
  const result = plan(sha, "completed", {
    workflowRun: true,
    skippedNewer: true,
  });
  expect(result.output).toContain("publish=true");
});
it("previewラベルのないPRはPreview buildが成功していても公開しない", () => {
  const result = plan(sha, "completed", { labels: [], workflowRun: true });
  expect(result.output).toBe("");
  expect(result.updates).toBe("");
});

it("artifact IDで取得しても公開runnerが読むcandidate直下へ展開する", () => {
  const workflow = readFileSync(".github/workflows/preview.yml", "utf8");
  const download = workflow
    .split(/- uses: actions\/download-artifact@v\d+/)[1]
    ?.split("# PRのApp/API")[0];
  // v4はID指定で1件だけ取るとartifact名のsubdirectoryへ展開した。版をまたいでも
  // candidate直下へ揃うよう、merge-multipleを明示する。
  expect(download).toContain("artifact-ids:");
  expect(download).toContain("merge-multiple: true");
});
