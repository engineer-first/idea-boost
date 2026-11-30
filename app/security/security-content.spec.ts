// @vitest-environment node
// 企業に渡す回答表が欠けたり、本文から引かない出典が残ったりしないようにする。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { IPA_CHECKLIST, SOURCES } from "./security-content";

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
