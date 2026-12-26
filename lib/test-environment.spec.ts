import { expect, it } from "vitest";

// ブラウザでは、コマの時刻と performance.now() の起点が同じ。ずれた環境では、両方を使う動き
// （ほかの人の付箋・カーソル）が、テストの起動が遅いほど始まらなくなる。
it("requestAnimationFrame の時刻は performance.now() と同じ時計", async () => {
  await new Promise((resolve) => setTimeout(resolve, 100));
  const requestedAt = performance.now();
  const frameAt = await new Promise<number>((resolve) =>
    requestAnimationFrame(resolve),
  );
  expect(frameAt).toBeGreaterThanOrEqual(requestedAt);
  expect(frameAt).toBeLessThanOrEqual(performance.now());
});
