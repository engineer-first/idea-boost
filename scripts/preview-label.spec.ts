// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = { name?: string; uses?: string; run?: string };
type Workflow = {
  name: string;
  on: Record<string, { types?: string[]; workflows?: string[] }>;
  jobs: Record<string, { if?: string; steps?: Step[] }>;
};
const workflow = (name: string): Workflow =>
  parse(
    readFileSync(
      new URL(`../.github/workflows/${name}`, import.meta.url),
      "utf8",
    ),
  );

// PRのPreviewは、人が動く画面で見たいときに preview ラベルを付けた PR だけで作る。
describe("PR Preview は preview ラベルを付けたときだけ", () => {
  const build = workflow("preview-build.yml");
  const preview = workflow("preview.yml");
  const ci = workflow("ci.yml");

  it("CI の build は Preview の bundle を作らず artifact も残さない", () => {
    const steps = ci.jobs.build.steps ?? [];
    expect(
      steps.some((step) => step.uses?.startsWith("actions/upload-artifact@")),
    ).toBe(false);
    expect(
      steps.some((step) => /preview/i.test(`${step.name} ${step.run}`)),
    ).toBe(false);
  });

  it("必須チェックと同じ名前のジョブを持たない", () => {
    for (const required of ["lint", "test", "browser", "build", "smoke"])
      expect(Object.keys(build.jobs)).not.toContain(required);
  });

  it("Preview build はラベル付け・push で起動し、ラベルのある同じリポジトリの PR だけを build する", () => {
    expect(build.on.pull_request.types).toEqual(
      expect.arrayContaining(["labeled", "synchronize", "reopened"]),
    );
    // PR を開いたときに付いているラベルは labeled でも届く。opened でも起動すると、
    // ラベルの無い PR ごとに skipped の run を1本ずつ増やすだけになる。
    expect(build.on.pull_request.types).not.toContain("opened");
    const condition = build.jobs["preview-build"].if ?? "";
    expect(condition).toContain(
      "contains(github.event.pull_request.labels.*.name, 'preview')",
    );
    expect(condition).toContain(
      "github.event.pull_request.head.repo.full_name == github.repository",
    );
  });

  it("preview 以外のラベル付けで起動した run は、実行中の build を取り消さない", () => {
    const { concurrency } = parse(
      readFileSync(
        new URL("../.github/workflows/preview-build.yml", import.meta.url),
        "utf8",
      ),
    ) as { concurrency: { group: string; "cancel-in-progress": boolean } };
    expect(concurrency["cancel-in-progress"]).toBe(true);
    expect(concurrency.group).toContain("github.event.label.name != 'preview'");
    expect(concurrency.group).toContain("github.run_id");
  });

  it("公開は Preview build の完了後、片付けはラベルを外したときと閉じたときに走る", () => {
    expect(preview.on.workflow_run.workflows).toEqual([build.name]);
    expect(preview.on.pull_request.types).toEqual(
      expect.arrayContaining(["labeled", "unlabeled", "closed"]),
    );
    const condition = preview.jobs.plan.if ?? "";
    expect(condition).toContain("github.event.label.name == 'preview'");
    expect(condition).toContain(
      "github.event.workflow_run.conclusion != 'skipped'",
    );
  });
});
