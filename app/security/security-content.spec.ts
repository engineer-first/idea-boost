// @vitest-environment node
// 企業に渡す回答表が欠けたり、本文から引かない出典が残ったりしないようにする。
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { AI_USES, IPA_CHECKLIST, SOURCES } from "./security-content";

it("IPA チェックシートの15項目に、No.1 から順に欠けずに回答する", () => {
  expect(IPA_CHECKLIST.map((row) => row.no)).toEqual(
    Array.from({ length: 15 }, (_, index) => index + 1),
  );
  for (const row of IPA_CHECKLIST) expect(row.detail.trim()).not.toBe("");
});

it("出典の一覧は、どれも本文から引いている", () => {
  const view = readFileSync(join(__dirname, "security-view.tsx"), "utf8");
  const cited = [...view.matchAll(/<Cite source="(\w+)"/g)].map(
    (match) => match[1],
  );
  for (const key of Object.keys(SOURCES)) expect(cited).toContain(key);
});

// 落ちたら、AI に送る場面がページの一覧とずれている。AI_USES・プライバシーのページ（AIを使う場面）・
// docs/product/ai-touchpoints.md を実装に合わせてから、AI_USES の source を直す。
it("サーバーで AI を呼ぶファイルは、どれも「AI の使い方」の一覧に載っている", () => {
  const root = join(__dirname, "../..");
  const callers = globSync("workers/**/*.ts", { cwd: root })
    .filter((file) => !file.endsWith(".spec.ts"))
    .filter((file) =>
      /\bai(?:\(\))?\s*\.run\s*\(/i.test(
        readFileSync(join(root, file), "utf8"),
      ),
    );
  expect(callers.sort()).toEqual(
    [...new Set(AI_USES.map((use) => use.source))].sort(),
  );
});
