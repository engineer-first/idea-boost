import { expect, it, vi } from "vitest";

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

it("偽の時計の間にフォーカスのある要素が消えても、本物の時計へ戻した後にコマが来る", async () => {
  vi.useFakeTimers();
  const button = document.body.appendChild(document.createElement("button"));
  button.focus();
  button.remove();
  vi.useRealTimers();
  const arrived = new Promise((resolve) =>
    requestAnimationFrame(() => resolve("来た")),
  );
  const late = new Promise((resolve) =>
    setTimeout(() => resolve("来ない"), 1000),
  );
  expect(await Promise.race([arrived, late])).toBe("来た");
});

it("同じコマの中で取り消した分は走らせず、コマの中で頼んだ分は次のコマで走らせる", async () => {
  const ran: string[] = [];
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      ran.push("1 つめ");
      cancelAnimationFrame(cancelled);
      requestAnimationFrame(() => {
        ran.push("次のコマ");
        resolve();
      });
    });
    const cancelled = requestAnimationFrame(() => ran.push("取り消した"));
    requestAnimationFrame(() => {
      ran.push("同じコマ");
      queueMicrotask(() => ran.push("コマの終わり"));
    });
  });
  expect(ran).toEqual(["1 つめ", "同じコマ", "コマの終わり", "次のコマ"]);
});
