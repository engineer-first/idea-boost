// 3-3 の案内動画（public/onboarding/step-3-3.webm）を撮り直す。
// Storybook の「3-3 評価の案内動画の撮影用」（実際の RoomBoardView・架空の付箋）を開き、
// 2 軸マップの全体を写したまま、付箋を価値が高く実現しやすい側へ運ぶまでを撮る。本番のデータには触れない。
//
//   npm run build-storybook && python3 -m http.server 6006 --directory storybook-static
//   node --no-warnings scripts/record-map-guide.mts [http://127.0.0.1:6006]
//
// 必要なもの: ffmpeg（macOS なら `brew install ffmpeg`）。
import { recordGuide } from "./guide-recording.mts";

await recordGuide({
  story: "room-roomboardview--map-guide-recording",
  file: "step-3-3.webm",
  height: 610,
  area: { x: 0, y: 107, width: 1280 },
  prepare: async (page) => {
    const note = page.locator(
      '[data-testid="note-card"][data-note-id="map-guide-2"]',
    );
    await note.waitFor();
    // scripts は DOM の型を読み込まないので、ブラウザ側の式は文字列で渡す。
    await page.evaluate("document.fonts.ready");
    // 開いた直後に出る案内は閉じる。
    await page.keyboard.press("Escape");
    // 切り出す場所の端で切れる部品は写さず、マップだけを見せる。場所は残すので盤面の大きさは変わらない。
    await page.addStyleTag({
      content:
        '[data-testid="board-header-row"], [data-testid="board-character-slot"], [data-testid="canvas-zoom-hud"] { visibility: hidden !important }',
    });
    await page.waitForTimeout(1200);
    const box = await note.boundingBox();
    if (!box) throw new Error("付箋が見つかりません");
    const grab = { x: box.x + box.width / 2, y: box.y + box.height * 0.65 };
    await page.mouse.move(grab.x - 120, grab.y + 40);
    return async () => {
      await page.waitForTimeout(500);
      await page.mouse.move(grab.x, grab.y, { steps: 16 });
      await page.waitForTimeout(250);
      await page.mouse.down();
      await page.mouse.move(grab.x + 150, grab.y - 95, { steps: 40 });
      await page.mouse.move(grab.x + 262, grab.y - 135, { steps: 30 });
      await page.waitForTimeout(350);
      await page.mouse.up();
      await page.waitForTimeout(1700);
    };
  },
});
