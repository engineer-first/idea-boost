// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  stabilizeActionIds,
  stableActionId,
  stableActionIds,
} from "./stable-action-ids.mts";

const ACTIONS = "features/room-lifecycle/logic/actions.ts";

/** Next.js と同じ形（使う引数の 1 バイト＋ビルドの鍵を混ぜたハッシュ）の ID。 */
const builtId = (key: string, name: string, args = "40") =>
  args + createHash("sha1").update(`${key}${name}`).digest("hex");

const entry = (exportedName: string, filename = ACTIONS) => ({
  workers: { "app/home/page": { moduleId: 1, async: false } },
  filename,
  exportedName,
});
const manifestOf = (key: string) => ({
  node: {
    [builtId(key, "createRoom")]: entry("createRoom"),
    [builtId(key, "joinRoom", "60")]: entry("joinRoom"),
  },
  edge: {},
  encryptionKey: key,
});

let dist: string;
beforeEach(async () => {
  dist = await mkdtemp(join(tmpdir(), "action-ids-"));
});
afterEach(() => rm(dist, { recursive: true, force: true }));

async function put(path: string, content: string | Buffer): Promise<void> {
  const target = join(dist, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}
const get = (path: string) => readFile(join(dist, path), "utf8");
const SERVER_MANIFEST = "server/server-reference-manifest.json";
const COPIED_MANIFEST = `standalone/.next/${SERVER_MANIFEST}`;

/** `next build` が出す物のうち、操作の ID が入るファイルだけを置く。 */
async function build(key: string): Promise<void> {
  const manifest = JSON.stringify(manifestOf(key));
  const create = builtId(key, "createRoom");
  await put(SERVER_MANIFEST, manifest);
  await put(COPIED_MANIFEST, manifest);
  // 画面ごとの一覧には、その画面が使う操作だけが載る。使わない画面では空になる。
  await put(
    "server/app/home/page/server-reference-manifest.json",
    JSON.stringify({ node: { [create]: entry("createRoom") }, edge: {} }),
  );
  await put(
    "server/app/_global-error/page/server-reference-manifest.json",
    JSON.stringify({ node: {}, edge: {} }),
  );
  await put("standalone/.next/server/chunks/home.js", `a("${create}",run)`);
  await put("static/chunks/home.js", `createServerReference("${create}")`);
}

describe("操作の ID", () => {
  it("鍵が違う 2 つのビルドでも、同じ操作は同じ ID になる", () => {
    const first = [...stableActionIds(manifestOf("鍵1")).values()];
    expect([...stableActionIds(manifestOf("鍵2")).values()]).toEqual(first);
    expect(first).toHaveLength(2);
    for (const id of first) expect(id).toMatch(/^[0-9a-f]{42}$/);
  });

  it("関数名・ファイル・使う引数のどれかが違えば、別の ID になる", () => {
    const id = builtId("鍵", "createRoom");
    const ids = [
      stableActionId(id, ACTIONS, "createRoom"),
      stableActionId(id, ACTIONS, "joinRoom"),
      stableActionId(id, "features/room/logic/actions.ts", "createRoom"),
      // 1 つめの引数だけを使う操作から、2 つめも使う操作に変わった。
      stableActionId(`60${id.slice(2)}`, ACTIONS, "createRoom"),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("一覧にファイル名か関数名が無い、または操作が 1 つも無いときは失敗する", () => {
    const id = builtId("鍵", "createRoom");
    expect(() =>
      stableActionIds({ node: { [id]: { workers: {} } }, edge: {} }),
    ).toThrow();
    expect(() => stableActionIds({ node: {}, edge: {} })).toThrow(
      "1 つも見つかりません",
    );
  });
});

// 部品や関数の中に書いた "use server" には名前が無く、Next.js がファイルの中の順番の番号を付ける。
it("関数の中に書いた操作は、順番がずれると別の操作に届くので失敗する", () => {
  const id = builtId("鍵", "0");
  expect(() =>
    stableActionIds({
      node: { [id]: entry("$$RSC_SERVER_ACTION_0", "app/home/page.tsx") },
      edge: {},
    }),
  ).toThrow("app/home/page.tsx");
});

describe("ビルドの出力の書き換え", () => {
  it("前の版の画面が送る ID を、鍵の違う次の版のサーバーが知っている", async () => {
    await build("鍵1");
    await stabilizeActionIds(dist);
    const oldScreen = (await get("static/chunks/home.js")).match(
      /[0-9a-f]{42}/,
    )?.[0];

    await build("鍵2");
    expect(await stabilizeActionIds(dist)).toBe(2);
    const { node } = JSON.parse(await get(COPIED_MANIFEST));
    expect(node[oldScreen as string]).toEqual(entry("createRoom"));
    expect(await get("standalone/.next/server/chunks/home.js")).toBe(
      `a("${oldScreen}",run)`,
    );
    expect(await get("static/chunks/home.js")).toBe(
      `createServerReference("${oldScreen}")`,
    );
  });

  it("引数の暗号化に使う鍵・ほかのハッシュ・文字でないファイルは変えない", async () => {
    await build("鍵1");
    const longer = createHash("sha256").update("別の値").digest("hex");
    const image = Buffer.from([0xff, 0xd8, 0x00, 0x80, 0xe3]);
    await put("server/other.js", longer);
    await put("static/media/a.jpg", image);
    await stabilizeActionIds(dist);
    expect(JSON.parse(await get(SERVER_MANIFEST)).encryptionKey).toBe("鍵1");
    expect(await get("server/other.js")).toBe(longer);
    expect(await readFile(join(dist, "static/media/a.jpg"))).toEqual(image);
  });

  it("開発サーバーが直下の dev に残した出力は読まず、アプリの dev の画面は書き換える", async () => {
    await build("鍵1");
    // next build は .next/dev を消さない。中の ID は、開発サーバーが別の鍵で作った物。
    const left = JSON.stringify(manifestOf("開発の鍵"));
    await put(`dev/${SERVER_MANIFEST}`, left);
    const page = `server/app/dev/verify/page/server-reference-manifest.json`;
    await put(page, JSON.stringify(manifestOf("鍵1")));
    await stabilizeActionIds(dist);
    expect(await get(`dev/${SERVER_MANIFEST}`)).toBe(left);
    expect(await get(page)).not.toContain(builtId("鍵1", "createRoom"));
  });

  it("2 回かけても同じ結果になる", async () => {
    await build("鍵1");
    await stabilizeActionIds(dist);
    const once = await get(COPIED_MANIFEST);
    await stabilizeActionIds(dist);
    expect(await get(COPIED_MANIFEST)).toBe(once);
  });

  it("OpenNext が使う写しに、置き換えられない操作が残っていれば失敗する", async () => {
    await build("鍵1");
    await put(COPIED_MANIFEST, JSON.stringify(manifestOf("別の鍵")));
    await expect(stabilizeActionIds(dist)).rejects.toThrow("standalone");
  });

  it.each(["static/chunks/b.js", "standalone/.next/server/chunks/b.js"])(
    "%s に、置き換えられない形で前の ID が残っていれば失敗する",
    async (path) => {
      await build("鍵1");
      // 直前に 16 進の文字が続くと、ID の区切りが分からず置き換えられない。
      await put(path, `r("\\x22${builtId("鍵1", "joinRoom", "60")}\\x22")`);
      await expect(stabilizeActionIds(dist)).rejects.toThrow(path);
    },
  );

  it("ブラウザへ配る JS に操作の ID が見つからなければ失敗する", async () => {
    await build("鍵1");
    await put("static/chunks/home.js", "createServerReference(name)");
    await expect(stabilizeActionIds(dist)).rejects.toThrow("ブラウザ");
  });
});
