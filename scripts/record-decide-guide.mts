// 1-5 の案内動画（public/onboarding/step-1-5.webm）を撮り直す。
// Storybook の「1-5 決定の案内動画の撮影用」（実際の RoomBoardView・架空の付箋）を開き、
// 開いた直後から決定のはんこを持っている盤面で、はんこを付箋へ運んで押し、はんこが落ちるまでを撮る。
// 本番のデータには触れない。
//
//   npm run build-storybook && python3 -m http.server 6006 --directory storybook-static
//   node --no-warnings scripts/record-decide-guide.mts [http://127.0.0.1:6006]
//
// 必要なもの: ffmpeg（macOS なら `brew install ffmpeg`）。
import { recordGuide } from "./guide-recording.mts";

await recordGuide({
  story: "room-roomboardview--decide-guide-recording",
  file: "step-1-5.webm",
  prepare: async (page) => {
    const tray = page.getByTestId("decision-mode-tray");
    await tray.getByRole("button", { name: "決定", pressed: true }).waitFor();
    // scripts は DOM の型を読み込まないので、ブラウザ側の式は文字列で渡す。
    await page.evaluate("document.fonts.ready");
    const target = page.getByRole("button", {
      name: "採用する付箋: 学食の席が見つからない",
    });
    const box = await target.boundingBox();
    const trayBox = await tray.boundingBox();
    if (!box || !trayBox) throw new Error("候補が見つかりません");
    const start = { x: trayBox.x + trayBox.width + 60, y: trayBox.y };
    await page.mouse.move(start.x - 30, start.y + 20);
    return async () => {
      await page.mouse.move(start.x, start.y, { steps: 6 });
      await page.waitForTimeout(900);
      // 盤面から候補へ運ぶ。候補の上ではカーソルがはんこになって付いて動く。
      await page.mouse.move(box.x + 40, box.y + 110, { steps: 25 });
      await page.waitForTimeout(250);
      await page.mouse.move(box.x + 90, box.y + 75, { steps: 12 });
      await page.waitForTimeout(700);
      await page.mouse.down();
      await page.waitForTimeout(90);
      await page.mouse.up();
      await page.waitForTimeout(1800);
    };
  },
});
