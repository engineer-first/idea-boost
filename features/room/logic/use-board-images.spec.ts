import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardImage } from "@/contracts/board-image";
import { buildBoardImage } from "@/contracts/board-image.fixture";

const mocks = vi.hoisted(() => ({ shrink: vi.fn() }));
vi.mock("./board-image-shrink", () => ({ shrinkBoardImage: mocks.shrink }));

import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { useBoardImages } from "./use-board-images";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

const roomId = "60000000-0000-4000-8000-000000000000";
const area = { x: 0, y: 0, width: 1200, height: 800 };
const one = buildBoardImage({ x: 0, y: 0, width: 200, height: 100 });
const two = buildBoardImage({
  id: "72222222-2222-4222-8222-222222222222",
  seq: 2,
  x: 600,
  y: 300,
  width: 100,
  height: 200,
});

function setup(images: BoardImage[] = [one, two]) {
  const send = vi.fn();
  const upload = vi.fn(async () =>
    Response.json({ ok: true, image: buildBoardImage() }),
  );
  const hook = renderHook(
    (props: { images: BoardImage[] }) =>
      useBoardImages({
        roomId,
        images: props.images,
        send,
        connected: true,
        enabled: true,
        upload,
        bake: async (html: string) => `baked:${html}`,
      }),
    { initialProps: { images } },
  );
  return { send, upload, hook };
}
beforeEach(() => vi.resetAllMocks());

describe("useBoardImages", () => {
  it("外から選びを差し替えるときは、板にある画面だけを選ぶ（範囲選択で一緒に選ぶ）", () => {
    const { hook } = setup();
    act(() => hook.result.current.replaceSelection([two.id, "gone"]));
    expect([...hook.result.current.selectedIds]).toEqual([two.id]);
  });

  it("縮めた画像とコードの要約を、見えている所の空きに置く大きさで送る", async () => {
    const { upload, hook } = setup([]);
    mocks.shrink.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/webp" }),
      width: 1600,
      height: 800,
    });
    await act(() =>
      hook.result.current.add(
        [
          { kind: "image", blob: new Blob(["a"], { type: "image/png" }) },
          { kind: "code", summary: "見出し: ログイン" },
        ],
        area,
        [],
      ),
    );
    expect(upload).toHaveBeenCalledTimes(2);
    const [url, init] = upload.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const query = new URL(url, "https://app.test").searchParams;
    expect(url.startsWith(`/api/rooms/${roomId}/images?`)).toBe(true);
    expect(query.get("kind")).toBe("image");
    expect(query.get("width")).toBe("480");
    expect(query.get("height")).toBe("240");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
      "image/webp",
    );
    const [, codeInit] = upload.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect((codeInit.headers as Record<string, string>)["Content-Type"]).toBe(
      "text/plain; charset=utf-8",
    );
    expect(hook.result.current.notice).toBeNull();
  });

  it("決まった ID で置く画面が、もう板にあれば置かずに次へ進む（二人が同時に押しても 1 組）", async () => {
    const { upload, hook } = setup([]);
    mocks.shrink.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/webp" }),
      width: 780,
      height: 1560,
    });
    upload.mockResolvedValueOnce(
      Response.json({ ok: false, reason: "unavailable" }),
    );
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const source = { kind: "image", blob: new Blob(["a"]) } as const;
    await act(() =>
      hook.result.current.add([source, source], area, [], "pick", ids),
    );
    const calls = upload.mock.calls as unknown as [string][];
    expect(
      calls.map(([url]) =>
        new URL(url, "https://app.test").searchParams.get("id"),
      ),
    ).toEqual(ids);
    expect(hook.result.current.notice).toBeNull();
  });

  it("画面の HTML は、焼き固めた HTML として、描く窓の縦横の比で横 1 列に並べて送る", async () => {
    const { upload, hook } = setup([]);
    const html =
      '<!DOCTYPE html><html><body><div class="max-w-md" data-stitch-vh="min-h-[884px]===min-h-screen"></div></body></html>';
    await act(() =>
      hook.result.current.add(
        [
          { kind: "html", html },
          { kind: "html", html },
        ],
        area,
        [],
      ),
    );
    expect(upload).toHaveBeenCalledTimes(2);
    const calls = upload.mock.calls as unknown as [string, RequestInit][];
    const queries = calls.map(
      ([url]) => new URL(url, "https://app.test").searchParams,
    );
    expect(queries.map((query) => query.get("kind"))).toEqual(["code", "code"]);
    expect(queries[0]?.get("height")).toBe("640");
    expect(queries[0]?.get("y")).toBe(queries[1]?.get("y"));
    const init = calls[0]?.[1];
    if (!init) throw new Error("送っていない");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
      "text/html; charset=utf-8",
    );
    // 貼った本人のタブで焼き固めた HTML を送る。
    expect(await (init.body as Blob).text()).toBe(`baked:${html}`);
  });

  it("上限・形式で置けなければ、その場の知らせにして残りを送らない", async () => {
    const { upload, hook } = setup([]);
    upload.mockResolvedValueOnce(Response.json({ ok: false, reason: "limit" }));
    await act(() =>
      hook.result.current.add(
        [
          { kind: "code", summary: "1" },
          { kind: "code", summary: "2" },
        ],
        area,
        [],
      ),
    );
    expect(upload).toHaveBeenCalledTimes(1);
    expect(hook.result.current.notice).toBe("limit");
    act(() => hook.result.current.showNotice("format"));
    expect(hook.result.current.notice).toBe("format");
    act(() => hook.result.current.dismissNotice());
    expect(hook.result.current.notice).toBeNull();
  });

  it("読めない画像は形式の知らせにする", async () => {
    const { upload, hook } = setup([]);
    mocks.shrink.mockResolvedValue(null);
    await act(() =>
      hook.result.current.add(
        [{ kind: "image", blob: new Blob(["a"], { type: "image/png" }) }],
        area,
        [],
      ),
    );
    expect(upload).not.toHaveBeenCalled();
    expect(hook.result.current.notice).toBe("format");
  });

  it("選んだ画面を横に並べ、元に戻すと前の位置と大きさに戻す", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.select(one.id, false));
    act(() => hook.result.current.select(two.id, true));
    expect(hook.result.current.canArrange).toBe(true);
    act(() => hook.result.current.arrange());
    expect(send).toHaveBeenLastCalledWith({
      type: "image:place",
      placements: [
        { imageId: one.id, x: 0, y: 0, width: 200, height: 100 },
        { imageId: two.id, x: 232, y: 0, width: 50, height: 100 },
      ],
    });
    expect(hook.result.current.canUndo).toBe(true);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "image:place",
      placements: [
        { imageId: one.id, x: 0, y: 0, width: 200, height: 100 },
        { imageId: two.id, x: 600, y: 300, width: 100, height: 200 },
      ],
    });
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("動かした画面を元に戻せる", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.move(two.id, 10, 20));
    expect(send).toHaveBeenLastCalledWith({
      type: "image:place",
      placements: [{ imageId: two.id, x: 10, y: 20, width: 100, height: 200 }],
    });
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "image:place",
      placements: [
        { imageId: two.id, x: 600, y: 300, width: 100, height: 200 },
      ],
    });
  });

  it("動かした画面は、届く前から動かした位置で返し、届くまで元の位置へ戻さない（離した直後のちらつき）", () => {
    const { hook } = setup();
    const before = hook.result.current.images;
    act(() => hook.result.current.move(two.id, 10, 20));
    const moved = hook.result.current.images.find(
      (image) => image.id === two.id,
    );
    expect(moved).toMatchObject({ x: 10, y: 20, width: 100, height: 200 });
    // 動かしていない画面は同じ物のまま返す。
    expect(hook.result.current.images[0]).toBe(before[0]);
    // 届いた位置で描き直しても同じ位置。
    hook.rerender({ images: [one, { ...two, x: 10, y: 20 }] });
    expect(
      hook.result.current.images.find((image) => image.id === two.id),
    ).toMatchObject({ x: 10, y: 20 });
  });

  it("並べた画面も、届く前から並べた位置と大きさで返す", () => {
    const { hook } = setup();
    act(() => hook.result.current.select(one.id, false));
    act(() => hook.result.current.select(two.id, true));
    act(() => hook.result.current.arrange());
    expect(
      hook.result.current.images.find((image) => image.id === two.id),
    ).toMatchObject({ x: 232, y: 0, width: 50, height: 100 });
  });

  it("選んだ画面を消し、元に戻すと戻す。板から消えた画面は選びから外す", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.select(one.id, false));
    act(() => hook.result.current.removeSelected());
    expect(send).toHaveBeenLastCalledWith({
      type: "image:delete",
      imageId: one.id,
    });
    hook.rerender({ images: [two] });
    expect(hook.result.current.selectedIds.size).toBe(0);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "image:undelete",
      imageId: one.id,
    });
  });

  it("消す画面を渡せば、選んでいる画面ではなくその画面だけを消す", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.select(one.id, false));
    act(() => hook.result.current.removeSelected([two.id]));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith({
      type: "image:delete",
      imageId: two.id,
    });
  });

  it("次の元に戻すで戻る操作の時刻を出し、戻すと前の操作の時刻になる", () => {
    const { hook } = setup();
    expect(hook.result.current.undoAt).toBeNull();
    act(() => hook.result.current.move(one.id, 10, 10));
    expect(hook.result.current.undoAt).toEqual(expect.any(Number));
    act(() => hook.result.current.undo());
    expect(hook.result.current.undoAt).toBeNull();
  });
});

describe("置いた・置けなかった画面の計測（ファイル名・中身は送らない）", () => {
  it("落とした画像を置けたら入口と枚数の帯を送る", async () => {
    const { hook } = setup([]);
    mocks.shrink.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/webp" }),
      width: 1600,
      height: 800,
    });
    await act(() =>
      hook.result.current.add(
        [{ kind: "image", blob: new Blob(["a"], { type: "image/png" }) }],
        area,
        [],
        "drop",
      ),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_image_added", {
      entry: "drop",
      count: "1",
    });
  });

  it("画面の HTML（Stitch）を貼ったら入口を stitch にし、画面の枚数を帯で送る", async () => {
    const { hook } = setup([]);
    const html = "<!DOCTYPE html><html><body>secret</body></html>";
    await act(() =>
      hook.result.current.add(
        [
          { kind: "html", html },
          { kind: "html", html },
          { kind: "html", html },
        ],
        area,
        [],
        "paste",
      ),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_image_added", {
      entry: "stitch",
      count: "2-4",
    });
    expect(
      JSON.stringify(vi.mocked(captureAnalyticsEvent).mock.calls),
    ).not.toContain("secret");
  });

  it("置けなかったら入口と失敗の種類を送り、置けたとは数えない", async () => {
    const { upload, hook } = setup([]);
    upload.mockResolvedValueOnce(Response.json({ ok: false, reason: "limit" }));
    await act(() =>
      hook.result.current.add(
        [{ kind: "code", summary: "1" }],
        area,
        [],
        "drop",
      ),
    );
    expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
      ["board_image_failed", { entry: "stitch", reason: "limit" }],
    ]);
  });

  it("読めない画像は format、受けられないファイル・Figma 用のコピーは reject で数える", async () => {
    const { hook } = setup([]);
    mocks.shrink.mockResolvedValue(null);
    await act(() =>
      hook.result.current.add(
        [{ kind: "image", blob: new Blob(["a"], { type: "image/png" }) }],
        area,
        [],
        "paste",
      ),
    );
    act(() => hook.result.current.reject("pick", "format"));
    act(() => hook.result.current.reject("paste", "figma"));
    expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
      ["board_image_failed", { entry: "paste", reason: "format" }],
      ["board_image_failed", { entry: "pick", reason: "format" }],
      ["board_image_failed", { entry: "paste", reason: "figma" }],
    ]);
    expect(hook.result.current.notice).toBe("figma");
  });
});
