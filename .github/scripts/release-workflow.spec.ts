// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

function workflow(name: string) {
  return parse(
    readFileSync(new URL(`../workflows/${name}.yml`, import.meta.url), "utf8"),
  );
}

describe("本番公開と履歴の接続", () => {
  it("Deployの入口はActionsの起動だけにし、releaseへのpushでは本番に出さない", () => {
    // releaseへ直接pushしても本番に出ない（docs/development/guardrails.md）。
    // Promote ReleaseはGITHUB_TOKENでreleaseを進め、Deployを明示的に起動する。
    const deploy = workflow("deploy");
    expect(deploy.on).not.toHaveProperty("push");
    expect(deploy.on).toHaveProperty("workflow_dispatch");
    expect(deploy.on).not.toHaveProperty("release");
    expect(deploy.jobs.gate.if).toContain("refs/heads/release");
    const validation = deploy.jobs.gate.steps.find(
      (step: { name?: string }) =>
        step.name === "Validate release note before deployment",
    );
    expect(validation.run).toContain("release-automation.mts prepare");
    expect(deploy.jobs["deploy-api"].needs).toEqual(["gate", "browser", "e2e"]);
  });
  it("Cloudflareの鍵を使うジョブは、releaseだけが使えるenvironmentで動かす", () => {
    const deploy = workflow("deploy");
    for (const [name, job] of Object.entries(deploy.jobs) as [
      string,
      { environment?: string; steps?: { env?: Record<string, string> }[] },
    ][]) {
      const usesCloudflare = (job.steps ?? []).some((step) =>
        Object.values(step.env ?? {}).some((value) =>
          String(value).includes("secrets.CLOUDFLARE_"),
        ),
      );
      if (usesCloudflare)
        expect({ name, env: job.environment }).toEqual({
          name,
          env: "cloudflare",
        });
    }
  });
  it("health成功後だけ書込権限のある記録ジョブを実行する", () => {
    const deploy = workflow("deploy");
    const record = deploy.jobs["record-release"];
    expect(record.needs).toBe("health-check");
    expect(record.permissions).toEqual({ contents: "write", actions: "read" });
    expect(
      record.steps.some((step: { run?: string }) =>
        step.run?.includes("release-automation.mts actions"),
      ),
    ).toBe(true);
    expect(deploy.permissions.contents).toBe("read");
  });
  it("公開後はAPIの疎通に加えて、トップとログイン画面が描画されることを確かめる", () => {
    // /api/health は Worker の起動だけを見る。OpenNext の実行時エラーやルーティング崩れは
    // 画面を開かないと分からず、利用者が入口から入れない致命的な障害になる。
    const check = workflow("deploy").jobs["health-check"].steps.find(
      (step: { name?: string }) => step.name === "Check health",
    );
    expect(check.run).toContain('"$SITE_URL/api/health"');
    expect(check.run).toContain('"$SITE_URL/"');
    // 入口の Worker の描いた HTML に当たらず、アプリの Worker が描く /（workers/site-worker.spec.ts）。
    expect(check.run).toContain('"$SITE_URL/?check=app"');
    expect(check.run).toContain('"$SITE_URL/login"');
    // 公開直後の一時的な5xxやタイムアウトで、正常な公開を失敗扱いにしない。
    expect(check.run).toMatch(/http_code.*--retry \d/);
  });
  it("記録だけの再試行・外部手動記録を同じキューで直列化し、デプロイしない", () => {
    const retry = workflow("release-history");
    expect(retry.on).toHaveProperty("workflow_dispatch");
    expect(retry.concurrency).toEqual(workflow("deploy").concurrency);
    expect(retry.concurrency.queue).toBe("max");
    expect(retry.jobs.record.if).toContain("default_branch");
    const commands = retry.jobs.record.steps
      .map((step: { run?: string }) => step.run ?? "")
      .join("\n");
    expect(commands).toContain("release-automation.mts retry");
    expect(commands).not.toMatch(/npm run deploy|wrangler/);
  });
  it("release向けPRでは読取権限だけで公開対象commitの説明を事前検証する", () => {
    const check = workflow("release-note-check");
    expect(check.on.pull_request.branches).toEqual(["release"]);
    expect(check.permissions.contents).toBe("read");
    const preview = check.jobs.preview.steps.find(
      (step: { name?: string }) => step.name === "Preview release note",
    );
    expect(preview.env.TARGET_SHA).toBe(
      ["$", "{{ github.event.pull_request.head.sha }}"].join(""),
    );
    // 同じ PR の新しい push で古い検査を取り消す。
    expect(check.concurrency["cancel-in-progress"]).toBe(true);
    expect(JSON.stringify(check)).not.toContain("--publish");
    expect(JSON.stringify(check)).not.toContain("CLOUDFLARE");
  });
  it("公開操作はdevelopだけで実行し、説明確認後にreleaseを進める", () => {
    const promote = workflow("promote-release");
    expect(promote.on).toHaveProperty("workflow_dispatch");
    expect(promote.permissions).toEqual({
      contents: "write",
      actions: "write",
    });
    expect(promote.concurrency).toEqual(workflow("deploy").concurrency);
    expect(promote.jobs.promote.if).toContain("default_branch");
    const commands = promote.jobs.promote.steps
      .map((step: { run?: string }) => step.run ?? "")
      .join("\n");
    expect(
      commands.indexOf("release-automation.mts prepare"),
    ).toBeGreaterThanOrEqual(0);
    expect(commands.indexOf("promote-release.mts")).toBeGreaterThan(
      commands.indexOf("release-automation.mts prepare"),
    );
  });
});

it("古いジョブだけの再実行でも、各Workerの直前に現行の本番との差分を再検査する", () => {
  const deploy = workflow("deploy");
  for (const [job, deploymentName] of [
    ["deploy-api", "Apply D1 migrations (remote, idempotent)"],
    ["deploy-app", "Deploy app-worker"],
  ]) {
    const steps = deploy.jobs[job].steps as Array<{ name?: string }>;
    const validation = steps.findIndex(
      (step) => step.name === "Validate release note before deployment",
    );
    expect(validation).toBeGreaterThanOrEqual(0);
    expect(validation).toBeLessThan(
      steps.findIndex((step) => step.name === deploymentName),
    );
  }
});

it("通常公開と記録のみ再試行の両方で通知先と本番URLを渡す", () => {
  for (const [name, job] of [
    ["deploy", "record-release"],
    ["release-history", "record"],
  ]) {
    const step = workflow(name).jobs[job].steps.find(
      (step: { run?: string }) =>
        step.run?.includes("release-automation.mts") &&
        step.run.includes("--publish"),
    );
    expect(step.env.DISCORD_WEBHOOK_URL_RELEASE).toBe(
      ["$", "{{ secrets.DISCORD_WEBHOOK_URL_RELEASE }}"].join(""),
    );
    expect(step.env.NEXT_PUBLIC_SITE_URL).toBe(
      ["$", "{{ vars.NEXT_PUBLIC_SITE_URL }}"].join(""),
    );
  }
});
