// 1-4 の案内動画（public/onboarding/step-1-4.webm）を撮り直す。
// Storybook の「1-4 投票の案内動画の撮影用」（実際の RoomBoardView・架空の付箋）を開き、
// シールを選んで付箋へ貼り、自分のシールを押して取り消すと票が戻るまでを撮る。本番のデータには触れない。
//
//   npm run build-storybook && python3 -m http.server 6006 --directory storybook-static
//   node --no-warnings scripts/record-vote-guide.mts [http://127.0.0.1:6006]
//
// 必要なもの: ffmpeg（macOS なら `brew install ffmpeg`）。
import type { Locator } from "playwright";
import { recordGuide } from "./guide-recording.mts";

async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("操作する場所が見つかりません");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

await recordGuide({
  story: "room-roomboardview--vote-guide-recording",
  file: "step-1-4.webm",
  height: 600,
  prepare: async (page) => {
    const palette = page.getByRole("region", { name: "投票パレット" });
    await palette.waitFor();
    // scripts は DOM の型を読み込まないので、ブラウザ側の式は文字列で渡す。
    await page.evaluate("document.fonts.ready");
    // 開いた直後に出る案内は閉じる。
    await page.keyboard.press("Escape");
    const like = await centerOf(palette.getByRole("button", { name: /^客観/ }));
    const top = await centerOf(palette.getByRole("button", { name: /^主観/ }));
    const note = (id: string) =>
      centerOf(page.locator(`[data-testid="note-card"][data-note-id="${id}"]`));
    const liked = await note("decide-b-2");
    const loved = await note("decide-a-1");
    const press = async (point: { x: number; y: number }) => {
      await page.mouse.move(point.x, point.y, { steps: 22 });
      await page.waitForTimeout(200);
      await page.mouse.down();
      await page.waitForTimeout(90);
      await page.mouse.up();
      await page.waitForTimeout(450);
    };
    await page.mouse.move(top.x - 200, top.y);
    return async () => {
      await page.waitForTimeout(500);
      await press(like);
      await press({ x: liked.x, y: liked.y + 20 });
      await press(top);
      await press({ x: loved.x, y: loved.y + 20 });
      await page.waitForTimeout(500);
      // 使い切るとシールの選択が外れる。貼った自分のシールを押すと取り消せて、票が戻る。
      await press(
        await centerOf(
          page
            .getByTestId("board-vote-badge-decide-a-1")
            .locator("[data-vote-sticker-id]"),
        ),
      );
      await page.waitForTimeout(1100);
    };
  },
});
