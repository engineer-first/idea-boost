// Server Action の ID を、ビルドが変わっても同じ値にそろえる（ADR 0080）。
//
// Next.js は操作の ID を、ビルドごとに新しくなる鍵から作る。このため公開のたびに、開いたままの画面が
// 送る ID を新しい版が知らず、409（x-nextjs-action-not-found）で断る。読み直すまで、ゲストの開始も
// ルームの作成も通らない。ID を「ファイル名と関数名」だけから決まる値に置き換えると、次の版でも同じ
// 操作に届く。引数の暗号化に使う鍵には触らないので、新しい秘密は要らない。
//
// `npm run build` の最後に .next を書き換える。OpenNext はその後で .next を写すので、本番・Preview・
// smoke・E2E のどのビルドにも入る。Next.js の出力の形が変わって置き換えられないときは、ビルドを落とす。
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const MANIFEST_NAME = "server-reference-manifest.json";
// 先頭の 1 バイトは、操作の種類と、使う引数の位置（next/dist/shared/lib/server-reference-info）。
const ACTION_ID = /^[0-9a-f]{42}$/;
const ActionEntriesSchema = z.record(
  z.string().regex(ACTION_ID),
  z.object({ filename: z.string().min(1), exportedName: z.string().min(1) }),
);
const ManifestSchema = z.object({
  node: ActionEntriesSchema,
  edge: ActionEntriesSchema,
});

/** ファイル名と関数名から決まる ID。引数の使い方が変わると先頭の 1 バイトが変わり、古い画面からは届かない。 */
export function stableActionId(
  id: string,
  filename: string,
  exportedName: string,
): string {
  const name = createHash("sha256")
    .update(`${filename}#${exportedName}`)
    .digest("hex");
  return id.slice(0, 2) + name.slice(0, 40);
}

/** ビルドの一覧（server-reference-manifest.json）から、今の ID → 変わらない ID の対応を作る。 */
export function stableActionIds(manifest: unknown): Map<string, string> {
  const { node, edge } = ManifestSchema.parse(manifest);
  const ids = new Map<string, string>();
  for (const [id, { filename, exportedName }] of [
    ...Object.entries(node),
    ...Object.entries(edge),
  ]) {
    // 部品や関数の中に書いた操作は、名前の代わりにファイルの中の順番で呼ばれる。上に 1 つ足すと番号がずれ、
    // 前の版の画面のボタンが別の操作を動かすので、受け付けない。
    if (exportedName.startsWith("$$"))
      throw new Error(
        `${filename} の関数の中に "use server" があります。"use server" で始まるファイルから、名前を付けて書き出してください。`,
      );
    ids.set(id, stableActionId(id, filename, exportedName));
  }
  if (ids.size === 0)
    throw new Error("Server Action が 1 つも見つかりません。");
  if (new Set(ids.values()).size !== ids.size)
    throw new Error("別々の Server Action が同じ ID になります。");
  return ids;
}

/** 文の中の ID を置き換える。長さが同じなので、ソースマップの位置はずれない。 */
export function replaceActionIds(
  text: string,
  ids: ReadonlyMap<string, string>,
): string {
  return text.replace(
    /(?<![0-9a-f])[0-9a-f]{42}(?![0-9a-f])/g,
    (id) => ids.get(id) ?? id,
  );
}

// next build が消さずに残す、直下の物。前のビルドの控えと、開発サーバーの出力（ID は別の鍵で作られている）。
// 直下に限る。どの深さでも飛ばすと、アプリの /dev/… の画面が漏れる。
const KEPT_BY_NEXT_BUILD = new Set(["cache", "dev"]);

async function* filesIn(
  directory: string,
  skipped: ReadonlySet<string> = new Set(),
): AsyncGenerator<string> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      // 写した依存（node_modules）には ID が無い。
      if (entry.name !== "node_modules" && !skipped.has(entry.name))
        yield* filesIn(path);
    } else if (entry.isFile()) yield path;
  }
}

/** ビルドの出力を書き換え、置き換えた操作の数を返す。 */
export async function stabilizeActionIds(distDir: string): Promise<number> {
  const manifest = join(distDir, "server", MANIFEST_NAME);
  const ids = stableActionIds(JSON.parse(await readFile(manifest, "utf8")));
  const stable = new Set(ids.values());
  const replaced = [...ids.keys()].filter((id) => !stable.has(id));
  let sentToBrowser = false;
  // サーバーのコード・ブラウザへ配る JS・OpenNext が使う写し（standalone）を、同じ対応で書き換える。
  // どれかが古いままだと画面とサーバーの ID がずれ、どの操作も通らなくなる。
  for await (const path of filesIn(distDir, KEPT_BY_NEXT_BUILD)) {
    // 1 バイトを 1 文字として読み書きし、フォントや画像が混ざっていても中身を変えない。
    const before = await readFile(path, "latin1");
    const after = replaceActionIds(before, ids);
    if (after !== before) await writeFile(path, after, "latin1");
    if (replaced.some((id) => after.includes(id)))
      throw new Error(
        `${path} に、置き換えられない Server Action があります。`,
      );
    // 一覧は全体の 1 つのほかに、画面ごとの物と写しがある。
    if (basename(path) === MANIFEST_NAME) {
      const { node, edge } = ManifestSchema.parse(JSON.parse(after));
      if (Object.keys({ ...node, ...edge }).some((id) => !stable.has(id)))
        throw new Error(
          `${path} に、置き換えていない Server Action があります。`,
        );
    }
    if (relative(distDir, path).startsWith("static"))
      sentToBrowser ||= [...stable].some((id) => after.includes(id));
  }
  if (!sentToBrowser)
    throw new Error("ブラウザへ配る JS に Server Action の ID がありません。");
  return ids.size;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const count = await stabilizeActionIds(resolve(process.argv[2] ?? ".next"));
  console.log(
    `Server Action ${count} 個の ID を、版が変わっても同じ値にした。`,
  );
}
