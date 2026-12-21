// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { Agent, get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  relatedBrowserSpecs,
  serveStatic,
  storyIdPrefix,
} from "./browser-related.mts";

// 小さなリポジトリの写し。path → 中身。
const repo: Record<string, string> = {
  "features/entry/join-view.tsx": `import styles from "./entry.module.css";\nexport function JoinView() {}`,
  "features/entry/entry.module.css": `.join {}`,
  "features/entry/join-view.stories.tsx": `import { JoinView } from "./join-view";\nconst meta = { title: "RoomLifecycle/JoinRoomSection" };`,
  "app/home/home-view.tsx": `import { JoinView } from "@/features/entry/join-view";`,
  "app/home/home-view.stories.tsx": `import { HomeView } from "./home-view";\nexport default { title: "Home/HomeView" };`,
  "features/board/board.tsx": `export const Board = 1;`,
  "features/board/board.stories.tsx": `import { Board } from "./board";\nconst meta = { title: "Room/RoomBoardView" };`,
  "tests/browser/viewports.ts": `export const w = 1;`,
  "tests/browser/home.spec.ts": `import { w } from "./viewports";\nconst url = "iframe.html?id=home-homeview--default";`,
  "tests/browser/board.spec.ts": `const url = "iframe.html?id=room-roomboardview--voting";`,
  "tests/browser/lobby.spec.ts": `import { parse } from "@/features/board/board";`,
};
const read = (path: string) => repo[path] ?? "";
const files = Object.keys(repo);

describe("relatedBrowserSpecs: 変更したファイルに関係する browser の spec を選ぶ", () => {
  it("部品の CSS を変えたら、それを使う画面の stories を開く spec を選ぶ（import を逆にたどる）", () => {
    expect(
      relatedBrowserSpecs(["features/entry/entry.module.css"], files, read),
    ).toEqual(["tests/browser/home.spec.ts"]);
  });

  it("spec が import する部品やロジックを変えたら、その spec を選ぶ", () => {
    expect(
      relatedBrowserSpecs(["features/board/board.tsx"], files, read),
    ).toEqual(["tests/browser/board.spec.ts", "tests/browser/lobby.spec.ts"]);
  });

  it("spec 自身と、spec が読む補助のファイルの変更を拾う", () => {
    expect(
      relatedBrowserSpecs(["tests/browser/viewports.ts"], files, read),
    ).toEqual(["tests/browser/home.spec.ts"]);
  });

  it("今は無いファイル（消した stories など）が変更に入っていても読まずに続ける", () => {
    const strictRead = (path: string) => {
      if (!(path in repo)) throw new Error(`ENOENT: ${path}`);
      return repo[path] ?? "";
    };
    expect(
      relatedBrowserSpecs(
        ["features/board/old-sheet.stories.tsx", "features/board/board.tsx"],
        files,
        strictRead,
      ),
    ).toEqual(["tests/browser/board.spec.ts", "tests/browser/lobby.spec.ts"]);
  });

  it("画面に関係しない変更では何も選ばない", () => {
    expect(
      relatedBrowserSpecs(["docs/README.md", "workers/x.ts"], files, read),
    ).toEqual([]);
  });

  it("Storybook の設定・全体の CSS・依存を変えたら全部の spec を選ぶ", () => {
    for (const file of [
      ".storybook/preview.tsx",
      "app/globals.css",
      "package-lock.json",
      "vitest.browser.config.mts",
    ])
      expect(relatedBrowserSpecs([file], files, read), file).toHaveLength(3);
  });
});

describe("storyIdPrefix: stories の title から Storybook の id の頭を作る", () => {
  it("小文字にし、区切りを - にする", () => {
    expect(storyIdPrefix("RoomLifecycle/JoinRoomSection")).toBe(
      "roomlifecycle-joinroomsection",
    );
    expect(storyIdPrefix("Home/Home View")).toBe("home-home-view");
  });
});

describe("serveStatic: build した Storybook を配信する", () => {
  it("1本の接続で続けて応答を返す（毎回閉じると、手元の Mac で一時ポートを使い切る）", async () => {
    const directory = mkdtempSync(join(tmpdir(), "serve-static-"));
    writeFileSync(join(directory, "index.html"), "<p>ok</p>");
    const port = await freePort();
    const server = serveStatic(directory, port);
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const request = () =>
      new Promise<{ body: string; reused: boolean }>((resolve, reject) => {
        const req = get(
          { host: "127.0.0.1", port, path: "/index.html", agent },
          async (res) => {
            let body = "";
            for await (const chunk of res) body += chunk;
            resolve({ body, reused: req.reusedSocket });
          },
        ).on("error", reject);
      });
    try {
      await expect
        .poll(() => request().catch(() => undefined), { timeout: 10_000 })
        .toMatchObject({ body: "<p>ok</p>" });
      expect(await request()).toEqual({ body: "<p>ok</p>", reused: true });
    } finally {
      agent.destroy();
      server.kill();
      rmSync(directory, { recursive: true });
    }
  }, 20_000);
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        resolve(typeof address === "object" && address ? address.port : 0),
      );
    });
  });
}
