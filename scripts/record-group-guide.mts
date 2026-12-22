// 1-3 の案内動画（public/onboarding/step-1-3.webm）を撮り直す。
// Storybook の「1-3 整理の案内動画の撮影用」（実際の RoomBoardView・架空の付箋）を開き、
// 離れた付箋を似た付箋の隣へ運び、できたグループに名前を付けるまでを撮る。本番のデータには触れない。
//
//   npm run build-storybook && python3 -m http.server 6006 --directory storybook-static
//   node --no-warnings scripts/record-group-guide.mts [http://127.0.0.1:6006]
//
// 必要なもの: ffmpeg（macOS なら `brew install ffmpeg`）。
import { recordGuide } from "./guide-recording.mts";

await recordGuide({
  story: "room-roomboardview--group-guide-recording",
  file: "step-1-3.webm",
  height: 760,
  area: { x: 190, y: 246, width: 960 },
  prepare: async (page) => {
    const note = (id: string) =>
      page.locator(`[data-testid="note-card"][data-note-id="${id}"]`);
    await note("group-guide-3").waitFor();
    // scripts は DOM の型を読み込まないので、ブラウザ側の式は文字列で渡す。
    await page.evaluate("document.fonts.ready");
    // 開いた直後に出る案内は閉じる。
    await page.keyboard.press("Escape");
    // 読み込みの後、盤面が全体を収める動きを終えるのを待つ。
    await page.waitForTimeout(1200);
    const target = await note("group-guide-1").boundingBox();
    const moved = await note("group-guide-3").boundingBox();
    if (!target || !moved) throw new Error("付箋が見つかりません");
    const grab = { x: moved.x + 75, y: moved.y + 70 };
    const drop = { x: target.x + target.width + 12 + 75, y: target.y + 70 };
    await page.mouse.move(grab.x - 40, grab.y + 90);
    return async () => {
      await page.waitForTimeout(400);
      await page.mouse.move(grab.x, grab.y, { steps: 14 });
      await page.waitForTimeout(200);
      await page.mouse.down();
      await page.mouse.move((grab.x + drop.x) / 2, grab.y + 50, { steps: 24 });
      await page.mouse.move(drop.x, drop.y, { steps: 24 });
      await page.waitForTimeout(300);
      await page.mouse.up();
      await page.waitForTimeout(700);
      const name = page.getByTestId("group-name-display");
      const box = await name.boundingBox();
      if (!box) throw new Error("グループの名前が見つかりません");
      await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 16 });
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(300);
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("学び合う相手探し", { delay: 110 });
      await page.waitForTimeout(300);
      await page.keyboard.press("Enter");
      await page.mouse.move(box.x + 40, box.y - 40, { steps: 10 });
      await page.waitForTimeout(1200);
    };
  },
});
