import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import { useBoardImageTexts } from "./use-board-image-texts";

const roomId = "60000000-0000-4000-8000-000000000000";
const photo = buildBoardImage();
const code = buildBoardImage({
  id: "72222222-2222-4222-8222-222222222222",
  kind: "code",
});
const broken = buildBoardImage({
  id: "73333333-3333-4333-8333-333333333333",
  kind: "code",
});

it("コードの画面だけ要約を 1 度ずつ読み、読めなければ null にする", async () => {
  const load = vi.fn(async (url: string) =>
    url.endsWith(code.id)
      ? new Response("見出し: ログイン", {
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      : new Response("", { status: 404 }),
  );
  const { result, rerender } = renderHook(
    (props: { images: (typeof photo)[] }) =>
      useBoardImageTexts({ roomId, images: props.images, load }),
    { initialProps: { images: [photo, code, broken] } },
  );
  await waitFor(() =>
    expect(result.current.texts).toEqual({
      [code.id]: "見出し: ログイン",
      [broken.id]: null,
    }),
  );
  expect(result.current.htmlWidths).toEqual({});
  rerender({ images: [photo, code, broken] });
  expect(load).toHaveBeenCalledTimes(2);
  expect(load).toHaveBeenCalledWith(`/api/rooms/${roomId}/images/${code.id}`);
});

it.each([
  ["通信が切れて", () => Promise.reject(new TypeError("Failed to fetch"))],
  [
    "サーバーが一時的に返せず",
    () => Promise.resolve(new Response("", { status: 503 })),
  ],
])("%s読めなかった画面は、板が次に届いたときに読み直す", async (_, fail) => {
  const load = vi
    .fn(async (_url: string) => new Response("見出し: ログイン"))
    .mockImplementationOnce(fail);
  const { result, rerender } = renderHook(
    (props: { images: (typeof photo)[] }) =>
      useBoardImageTexts({ roomId, images: props.images, load }),
    { initialProps: { images: [code] } },
  );
  await waitFor(() => expect(result.current.texts[code.id]).toBeNull());
  rerender({ images: [code] });
  await waitFor(() =>
    expect(result.current.texts[code.id]).toBe("見出し: ログイン"),
  );
});

it("画面の HTML は、描く窓の幅を HTML から決めて印を付け、要約は HTML から作る", async () => {
  const page = buildBoardImage({
    id: "74444444-4444-4444-8444-444444444444",
    kind: "code",
  });
  const load = vi.fn(
    async () =>
      new Response(
        "<!DOCTYPE html><html><body><h1>一覧</h1><button>探す</button><script>x()</script></body></html>",
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      ),
  );
  const { result } = renderHook(() =>
    useBoardImageTexts({ roomId, images: [page], load }),
  );
  await waitFor(() => expect(result.current.htmlWidths[page.id]).toBe(390));
  expect(result.current.texts[page.id]).toContain("見出し: 一覧");
  expect(result.current.texts[page.id]).toContain("探す");
  expect(result.current.texts[page.id]).not.toContain("<");
});

it("縦に長い PC の画面も、PC の幅で描く", async () => {
  const page = buildBoardImage({
    id: "76666666-6666-4666-8666-666666666666",
    kind: "code",
  });
  const load = vi.fn(
    async () =>
      new Response(
        '<!DOCTYPE html><html><body><div data-stitch-vh="min-h-[1600px]===min-h-screen"><main class="grid lg:grid-cols-3"></main></div></body></html>',
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      ),
  );
  const { result } = renderHook(() =>
    useBoardImageTexts({ roomId, images: [page], load }),
  );
  await waitFor(() => expect(result.current.htmlWidths[page.id]).toBe(1280));
});
