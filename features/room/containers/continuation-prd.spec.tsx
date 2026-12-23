import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { prdAiRequestFixture } from "@/contracts/ai-requests.fixture";
import type { PrdResponse } from "@/contracts/outcome-prd";
import {
  emptyPrdResponseFixture,
  prdResponseFixture,
} from "@/contracts/outcome-prd.fixture";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import { prdBoardMaterialsFixture } from "@/contracts/prd-board-materials.fixture";
import { demoPrdOf } from "../logic/demo-outcome";
import { LAZY_MODULE_RETRY_MS } from "../logic/lazy-module";
import { type PrdDocConnection, prdDocRuntime } from "../logic/use-prd-doc";
import { BoardAreaStart } from "../molecules/board-area-start";
import { NextPathTags } from "../molecules/outcome-rim";
import { PrdCardTool } from "../molecules/prd-card-tool";
import { outcomePrdSections } from "../organisms/outcome-prd-sections-lazy";
import { ContinuationPrd, usePreloadContinuationPrd } from "./continuation-prd";

// 編集の部品は使うときに読む。読む前の動きは最後の数件で確かめる。
beforeAll(async () => {
  await Promise.all([prdDocRuntime.load(), outcomePrdSections.load()]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function connected() {
  const state: { doc: Y.Doc | null; awareness: Awareness | null } = {
    doc: null,
    awareness: null,
  };
  const connect = (doc: Y.Doc): PrdDocConnection => {
    state.doc = doc;
    state.awareness = new Awareness(doc);
    return {
      awareness: state.awareness,
      onSync: (listener) => queueMicrotask(() => listener(true)),
      onStatus: () => {},
      onClosed: () => {},
      destroy: () => {},
    };
  };
  return {
    connect,
    reading(): unknown {
      return state.awareness?.getLocalState()?.reading;
    },
    text(section: string): Y.Text {
      if (!state.doc) throw new Error("つないでいません");
      return state.doc.getText(prdDocTextKey(section));
    },
  };
}

/** GET は data を返し、POST は送った節を書いた結果を返す。送った本文を控える。 */
function stubPrdApi(data: PrdResponse) {
  const posts: unknown[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        section: string;
        body: string;
      };
      posts.push(body);
      return Response.json({
        ...data,
        sections: data.sections.map((section) =>
          section.key === body.section
            ? { ...section, body: body.body, revision: 1, author: "person" }
            : section,
        ),
      });
    }
    return Response.json(data);
  });
  vi.stubGlobal("fetch", fetchMock);
  return posts;
}

const materials = prdBoardMaterialsFixture();

function renderCard(
  props: Partial<Parameters<typeof ContinuationPrd>[0]> = {},
) {
  const fake = connected();
  const onViewChange = vi.fn();
  const view = render(
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view="board"
      onViewChange={onViewChange}
      onCloseSide={vi.fn()}
      inlineEditable
      sideHost={null}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
      {...props}
    />,
  );
  return { ...view, fake, onViewChange };
}

it("盤面の札で見ているだけのときは、ほかの人に PRD を開いている人として出さない。横・全画面で開くと出る", async () => {
  stubPrdApi(prdResponseFixture());
  const { fake, rerender } = renderCard();
  await screen.findByRole("region", { name: "企画書" });
  expect(fake.reading()).toBe(false);
  rerender(
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view="full"
      onViewChange={vi.fn()}
      onCloseSide={vi.fn()}
      inlineEditable
      sideHost={null}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
    />,
  );
  expect(fake.reading()).toBe(true);
});

it("盤面の札に節の名前と書いた文字の初めを出し、ほかの人が書くとその場で変わる", async () => {
  stubPrdApi(prdResponseFixture());
  const { fake } = renderCard();
  const card = await screen.findByRole("region", { name: "企画書" });
  act(() => fake.text("users").insert(0, "通勤する人"));
  expect(await within(card).findByText("通勤する人")).toBeVisible();
  expect(within(card).getByText("画面と流れ")).toBeVisible();
});

it("まだ誰も書いていない課題・解決策にだけ、決めた課題とアイデアを入れる", async () => {
  const data = emptyPrdResponseFixture();
  const posts = stubPrdApi(data);
  renderCard();
  await vi.waitFor(() => expect(posts).toHaveLength(2));
  expect(posts).toEqual([
    { section: "problem", revision: 0, body: data.source.issue },
    { section: "solution", revision: 0, body: data.source.idea },
  ]);
});

it("展示のデモでは、用意した見本を全部の節に入れて印を出し、書き換えると印が消える", async () => {
  const data = emptyPrdResponseFixture();
  const posts = stubPrdApi(data);
  const sample = demoPrdOf("lunch");
  const { fake } = renderCard({ sample });
  await vi.waitFor(() =>
    expect(posts).toEqual(
      data.sections.map(({ key }) => ({
        section: key,
        revision: 0,
        body: sample?.[key],
      })),
    ),
  );
  const card = await screen.findByRole("region", { name: "企画書" });
  expect(within(card).queryByText("見本")).toBeNull();
  act(() => fake.text("users").insert(0, sample?.users ?? ""));
  expect(await within(card).findByText("見本")).toBeVisible();
  act(() => fake.text("users").insert(0, "書き換えた"));
  await vi.waitFor(() => expect(within(card).queryByText("見本")).toBeNull());
});

it("人や AI がすでに書いた節には、決めた内容を入れない", async () => {
  const posts = stubPrdApi(prdResponseFixture());
  renderCard();
  await screen.findByRole("region", { name: "企画書" });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(posts).toEqual([]);
});

it("全画面で「画面と流れ」に、盤面の画面と投資の合計を名前なしで写す", async () => {
  stubPrdApi(prdResponseFixture());
  const { fake } = renderCard({ view: "full" });
  const screens = await screen.findByRole("group", { name: "画面と流れ" });
  fireEvent.click(
    within(screens).getByRole("button", { name: "盤面の画面と投資を入れる" }),
  );
  const written = fake.text("screens").toString();
  expect(written).toContain("画面 2（コード）：見出し: 返却する");
  expect(written).toContain("発表 1（画面 2）：$12");
  expect(written).toContain("決め手ではなく材料の 1 つ");
});

it("盤面に材料が無ければ、入れるボタンを押せない", async () => {
  stubPrdApi(prdResponseFixture());
  renderCard({ view: "full", materials: () => null });
  const screens = await screen.findByRole("group", { name: "画面と流れ" });
  expect(
    within(screens).getByRole("button", { name: "盤面の画面と投資を入れる" }),
  ).toBeDisabled();
});

it("書きかけの節から、節の名前を入れた一文で自分の Claude に続きを頼める", async () => {
  stubPrdApi({
    ...prdResponseFixture(),
    connector: { url: "https://ideaboost.test/api/mcp" },
  });
  const { fake } = renderCard({ view: "full" });
  await screen.findByRole("group", { name: "課題" });
  act(() => fake.text("problem").insert(0, "空きコマに"));
  const problem = screen.getByRole("group", { name: "課題" });
  const link = await within(problem).findByRole("link", {
    name: "続きを自分の AI に頼む",
  });
  const prompt = new URL(link.getAttribute("href") ?? "").searchParams.get("q");
  expect(prompt).toContain("「課題」の節の続き");
  expect(prompt).toContain("11111111-1111-4111-8111-111111111111");
});

it("自分の AI が待ち受けていれば、外へ移らずにその場で節の続きを頼み、答えを待つ間は「回答待ち」とやめるを出す", async () => {
  stubPrdApi({
    ...prdResponseFixture(),
    connector: { url: "https://ideaboost.test/api/mcp" },
  });
  const ask = vi.fn();
  const cancel = vi.fn();
  const { fake, rerender } = renderCard({
    view: "full",
    ai: { listening: true, pending: () => null, ask, cancel },
  });
  await screen.findByRole("group", { name: "課題" });
  act(() => fake.text("problem").insert(0, "空きコマに"));
  const problem = screen.getByRole("group", { name: "課題" });
  expect(
    within(problem).queryByRole("link", { name: "続きを自分の AI に頼む" }),
  ).toBeNull();
  fireEvent.click(
    await within(problem).findByRole("button", {
      name: "続きを自分の AI に頼む",
    }),
  );
  expect(ask).toHaveBeenCalledWith("problem");
  const waiting = prdAiRequestFixture();
  rerender(
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view="full"
      onViewChange={vi.fn()}
      onCloseSide={vi.fn()}
      inlineEditable
      sideHost={null}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
      ai={{
        listening: true,
        pending: (section) => (section === "problem" ? waiting : null),
        ask,
        cancel,
      }}
    />,
  );
  const again = screen.getByRole("group", { name: "課題" });
  expect(within(again).getByText("回答待ち")).toBeVisible();
  expect(
    within(again).queryByRole("button", { name: "続きを自分の AI に頼む" }),
  ).toBeNull();
  fireEvent.click(within(again).getByRole("button", { name: "やめる" }));
  expect(cancel).toHaveBeenCalledWith(waiting.id);
});

it("自分の AI が節に答えたら、だれが書いたかを読み直して AI の印を出す", async () => {
  stubPrdApi(prdResponseFixture());
  const ai = {
    listening: true,
    pending: () => null,
    ask: vi.fn(),
    cancel: vi.fn(),
    answered: 0,
  };
  const { rerender, fake } = renderCard({ ai });
  await screen.findByRole("region", { name: "企画書" });
  const gets = () =>
    vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method !== "POST")
      .length;
  const before = gets();
  rerender(
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view="board"
      onViewChange={vi.fn()}
      onCloseSide={vi.fn()}
      inlineEditable
      sideHost={null}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
      ai={{ ...ai, answered: 1 }}
    />,
  );
  await vi.waitFor(() => expect(gets()).toBe(before + 1));
});

it("盤面の札の上で、その場で節を読んで書ける", async () => {
  stubPrdApi(prdResponseFixture());
  renderCard();
  const card = await screen.findByRole("region", { name: "企画書" });
  const problem = await within(card).findByRole("group", { name: "課題" });
  expect(within(problem).getByRole("textbox")).toBeVisible();
});

it("札を書けない大きさのときは、札では同じ文書を触れない形で出して読むだけにし、横・全画面へ移れる", async () => {
  stubPrdApi(prdResponseFixture());
  const { onViewChange } = renderCard({ inlineEditable: false });
  const card = await screen.findByRole("region", { name: "企画書" });
  const section = await within(card).findByRole("group", {
    name: "画面と流れ",
  });
  // 書ける大きさのときと同じ文書を出す（盤面を縮めても札の高さが変わらない）。
  expect(section.closest("[inert]")).not.toBeNull();
  fireEvent.click(section);
  expect(onViewChange).toHaveBeenLastCalledWith("side");
  fireEvent.click(within(card).getByRole("button", { name: "横に並べて開く" }));
  expect(onViewChange).toHaveBeenLastCalledWith("side");
  fireEvent.click(within(card).getByRole("button", { name: "全画面で開く" }));
  expect(onViewChange).toHaveBeenLastCalledWith("full");
});

it("横に並べて開くと札は読むだけになり、横の欄で書ける。横から全画面・盤面へ 1 回で移れる", async () => {
  stubPrdApi(prdResponseFixture());
  const host = document.createElement("div");
  document.body.append(host);
  const { onViewChange } = renderCard({ view: "side", sideHost: host });
  const side = await screen.findByRole("complementary", { name: "企画書" });
  expect(
    within(await within(side).findByRole("group", { name: "課題" })).getByRole(
      "textbox",
    ),
  ).toBeVisible();
  const card = screen.getByRole("region", { name: "企画書" });
  expect(within(card).queryByRole("textbox")).toBeNull();
  fireEvent.click(within(side).getByRole("button", { name: "全画面で開く" }));
  expect(onViewChange).toHaveBeenLastCalledWith("full");
  fireEvent.click(within(side).getByRole("button", { name: "盤面で開く" }));
  expect(onViewChange).toHaveBeenLastCalledWith("board");
  host.remove();
});

it("全画面から、横・盤面へ 1 回で移れる", async () => {
  stubPrdApi(prdResponseFixture());
  const { onViewChange } = renderCard({ view: "full" });
  const dialog = await screen.findByRole("dialog", { name: "企画書" });
  await within(dialog).findByRole("group", { name: "課題" });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "横に並べて開く" }),
  );
  expect(onViewChange).toHaveBeenLastCalledWith("side");
  fireEvent.click(within(dialog).getByRole("button", { name: "盤面で開く" }));
  expect(onViewChange).toHaveBeenLastCalledWith("board");
});

it("全画面で「/」の一覧が開いているときの Esc は一覧だけを閉じ、もう一度押すと全画面を閉じる", async () => {
  stubTextMeasure();
  stubPrdApi(prdResponseFixture());
  const { onViewChange } = renderCard({ view: "full" });
  const dialog = await screen.findByTestId("prd-card-dialog");
  const box = await within(dialog).findByRole("textbox", { name: "使う人" });
  const view = EditorView.findFromDOM(box);
  if (!view) throw new Error("入力欄がありません");
  act(() => {
    view.focus();
    view.dispatch({
      changes: { from: 0, insert: "/" },
      selection: { anchor: 1 },
      userEvent: "input.type",
    });
  });
  expect(within(dialog).getByRole("listbox")).toBeVisible();
  fireEvent.keyDown(box, { key: "Escape" });
  expect(within(dialog).queryByRole("listbox")).toBeNull();
  expect(onViewChange).not.toHaveBeenCalled();
  // 打った「/」は文として残る。
  expect(view.state.doc.toString()).toBe("/");
  fireEvent.keyDown(box, { key: "Escape" });
  expect(onViewChange).toHaveBeenCalledWith("board");
});

it("空の節には空の表示を出さず、節の名前を押してもすぐ書ける", async () => {
  stubTextMeasure();
  stubPrdApi(emptyPrdResponseFixture());
  const fake = connected();
  renderCard({
    view: "full",
    connect: fake.connect,
    ai: {
      listening: true,
      pending: (section) =>
        section === "users" ? prdAiRequestFixture() : null,
      ask: vi.fn(),
      cancel: vi.fn(),
    },
  });
  const dialog = await screen.findByRole("dialog", { name: "企画書" });
  const field = (name: string) =>
    within(within(dialog).getByRole("group", { name }));
  await within(dialog).findByRole("group", { name: "機能" });
  expect(within(dialog).queryByText("まだ書いていません")).toBeNull();
  const box = field("機能").getByRole("textbox");
  expect(box).not.toHaveFocus();
  fireEvent.click(field("機能").getByRole("heading", { name: "機能" }));
  expect(box).toHaveFocus();
  expect(field("使う人").getByText("回答待ち")).toBeVisible();
  // 節の中のボタンを押したときは、入力欄へ移さない。
  fireEvent.click(field("使う人").getByRole("button", { name: "やめる" }));
  expect(field("使う人").getByRole("textbox")).not.toHaveFocus();
});

it("全画面を開いたボタンから開いて閉じると、そのボタンへフォーカスを戻す", async () => {
  stubPrdApi(prdResponseFixture());
  const { fake, onViewChange, rerender } = renderCard({
    inlineEditable: false,
  });
  const card = await screen.findByRole("region", { name: "企画書" });
  await within(card).findByText("画面と流れ");
  const opener = within(card).getByRole("button", { name: "全画面で開く" });
  act(() => opener.focus());
  const withView = (view: "board" | "full") => (
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view={view}
      onViewChange={onViewChange}
      onCloseSide={vi.fn()}
      inlineEditable={false}
      sideHost={null}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
    />
  );
  rerender(withView("full"));
  const dialog = await screen.findByRole("dialog", { name: "企画書" });
  await within(dialog).findByRole("group", { name: "課題" });
  await vi.waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  );
  fireEvent.keyDown(document.activeElement ?? dialog, { key: "Escape" });
  expect(onViewChange).toHaveBeenLastCalledWith("board");
  rerender(withView("board"));
  await vi.waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "企画書" })).toBeNull(),
  );
  // Radix は閉じた後の戻し先を次の周回で決める。
  await vi.waitFor(() => expect(opener).toHaveFocus());
});

// jsdom は文字の位置を測れないので、カーソルを置いたときの測りを空の矩形で代える。
function stubTextMeasure() {
  Range.prototype.getClientRects ??= () =>
    Object.assign([] as DOMRect[], {
      item: () => null,
    }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}

it("開き方を変えても、打っていた節とカーソルの位置を保つ", async () => {
  stubTextMeasure();
  stubPrdApi(prdResponseFixture());
  const host = document.createElement("div");
  document.body.append(host);
  const { fake, rerender } = renderCard({ view: "side", sideHost: host });
  const side = await screen.findByRole("complementary", { name: "企画書" });
  const users = await within(side).findByRole("group", { name: "使う人" });
  act(() => fake.text("users").insert(0, "通勤する人"));
  const editor = users.querySelector(".cm-editor");
  if (!(editor instanceof HTMLElement)) throw new Error("入力欄がありません");
  const before = EditorView.findFromDOM(editor);
  if (!before) throw new Error("入力欄がありません");
  act(() => {
    before.focus();
    before.dispatch({ selection: { anchor: 2 } });
  });
  rerender(
    <ContinuationPrd
      originRoomId="11111111-1111-4111-8111-111111111111"
      card={{ x: 100, y: 200 }}
      view="full"
      onViewChange={vi.fn()}
      onCloseSide={vi.fn()}
      inlineEditable
      sideHost={host}
      getZoom={() => 1}
      onMove={vi.fn()}
      materials={() => materials}
      connect={fake.connect}
    />,
  );
  const dialog = await screen.findByRole("dialog", { name: "企画書" });
  const again = within(dialog).getByRole("group", { name: "使う人" });
  const next = again.querySelector(".cm-editor");
  if (!(next instanceof HTMLElement)) throw new Error("入力欄がありません");
  const after = EditorView.findFromDOM(next);
  await vi.waitFor(() => expect(after?.hasFocus).toBe(true));
  expect(after?.state.selection.main.head).toBe(2);
  host.remove();
});

it("成果の PRD を読み込めないと、札に読み込めないことを出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 404 })),
  );
  renderCard({ inlineEditable: false });
  expect(
    await screen.findByText(
      "企画書を読み込めませんでした。全画面で開くと読み込み直せます。",
    ),
  ).toBeVisible();
});

it("開き方を変えていなければ、札の文書が作り直されても打っていた節へカーソルを戻さない", async () => {
  stubTextMeasure();
  stubPrdApi(prdResponseFixture());
  const { rerender, fake } = renderCard();
  const card = await screen.findByRole("region", { name: "企画書" });
  const users = await within(card).findByRole("group", { name: "使う人" });
  const editor = users.querySelector(".cm-editor");
  if (!(editor instanceof HTMLElement)) throw new Error("入力欄がありません");
  const view = EditorView.findFromDOM(editor);
  if (!view) throw new Error("入力欄がありません");
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: 0 } });
  });
  const props = {
    originRoomId: "11111111-1111-4111-8111-111111111111",
    card: { x: 100, y: 200 },
    view: "board" as const,
    onViewChange: vi.fn(),
    onCloseSide: vi.fn(),
    sideHost: null,
    getZoom: () => 1,
    onMove: vi.fn(),
    materials: () => materials,
    connect: fake.connect,
  };
  // 盤面を縮めて読むだけにしてから、また書ける大きさへ戻す。
  rerender(<ContinuationPrd {...props} inlineEditable={false} />);
  act(() => (document.activeElement as HTMLElement | null)?.blur());
  rerender(<ContinuationPrd {...props} inlineEditable />);
  await within(card).findByRole("group", { name: "使う人" });
  expect(card.querySelector(".cm-editor.cm-focused")).toBeNull();
});

it("盤面が読むだけの大きさのときに札へ戻したなら、後で拡大してもカーソルを戻さない", async () => {
  stubTextMeasure();
  stubPrdApi(prdResponseFixture());
  const host = document.createElement("div");
  document.body.append(host);
  const { fake, rerender } = renderCard({ view: "side", sideHost: host });
  const side = await screen.findByRole("complementary", { name: "企画書" });
  const users = await within(side).findByRole("group", { name: "使う人" });
  const editor = users.querySelector(".cm-editor");
  if (!(editor instanceof HTMLElement)) throw new Error("入力欄がありません");
  const view = EditorView.findFromDOM(editor);
  if (!view) throw new Error("入力欄がありません");
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: 0 } });
  });
  const props = {
    originRoomId: "11111111-1111-4111-8111-111111111111",
    card: { x: 100, y: 200 },
    view: "board" as const,
    onViewChange: vi.fn(),
    onCloseSide: vi.fn(),
    sideHost: host,
    getZoom: () => 1,
    onMove: vi.fn(),
    materials: () => materials,
    connect: fake.connect,
  };
  rerender(<ContinuationPrd {...props} inlineEditable={false} />);
  act(() => (document.activeElement as HTMLElement | null)?.blur());
  rerender(<ContinuationPrd {...props} inlineEditable />);
  const card = screen.getByRole("region", { name: "企画書" });
  await within(card).findByRole("group", { name: "使う人" });
  expect(card.querySelector(".cm-editor.cm-focused")).toBeNull();
  host.remove();
});

it("入力欄の部品が届くまでは読み込み中と出し、先に届いた文書の文は届いた後の入力欄に全部出る", async () => {
  stubTextMeasure();
  stubPrdApi(prdResponseFixture());
  const sections = await outcomePrdSections.load();
  vi.spyOn(outcomePrdSections, "loaded").mockReturnValue(null);
  let arrive = (_: typeof sections) => {};
  vi.spyOn(outcomePrdSections, "load").mockReturnValue(
    new Promise((resolve) => {
      arrive = resolve;
    }),
  );
  const { fake } = renderCard({ view: "full" });
  const dialog = await screen.findByRole("dialog", { name: "企画書" });
  act(() => fake.text("users").insert(0, "通勤する人"));
  expect(
    await within(dialog).findByText("企画書の下書きを読み込み中…"),
  ).toBeVisible();
  expect(within(dialog).queryByRole("textbox")).toBeNull();
  await act(async () => arrive(sections));
  expect(
    await within(dialog).findByRole("textbox", { name: "使う人" }),
  ).toHaveTextContent("通勤する人");
  expect(within(dialog).queryByText("企画書の下書きを読み込み中…")).toBeNull();
});

it("入力欄の部品を読めないと読み込み直す道を出し、読み直せたらそのまま書ける", async () => {
  stubPrdApi(prdResponseFixture());
  const sections = await outcomePrdSections.load();
  vi.useFakeTimers();
  vi.spyOn(outcomePrdSections, "loaded").mockReturnValue(null);
  vi.spyOn(outcomePrdSections, "load")
    .mockRejectedValueOnce(new Error("ChunkLoadError"))
    .mockResolvedValue(sections);
  renderCard({ view: "full" });
  await act(() => vi.advanceTimersByTimeAsync(0));
  const dialog = screen.getByRole("dialog", { name: "企画書" });
  expect(within(dialog).getByRole("alert")).toHaveTextContent(
    "企画書の下書きにつながりません。",
  );
  expect(
    within(dialog).getByRole("button", { name: "読み込み直す" }),
  ).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(LAZY_MODULE_RETRY_MS));
  expect(within(dialog).queryByRole("alert")).toBeNull();
  expect(within(dialog).getByRole("textbox", { name: "使う人" })).toBeVisible();
});

const bounds = { x: 0, y: 0, width: 100, height: 100 };
function Board({ enabled }: { enabled: boolean }) {
  usePreloadContinuationPrd(enabled);
  return (
    <>
      <NextPathTags
        tags={[
          { key: "take", bounds },
          { key: "prd", bounds },
        ]}
        onSelect={vi.fn()}
      />
      <BoardAreaStart area="prd" bounds={bounds} onStart={vi.fn()} />
      <PrdCardTool buttonClassName="" side="right" onPress={vi.fn()} />
    </>
  );
}

it("札を置くボタンに触れたときだけ編集の部品を先に読む。盤面を開いただけ・ほかの道に触れただけでは読まない", () => {
  const load = vi.spyOn(outcomePrdSections, "load");
  const { rerender } = render(<Board enabled />);
  const [take, ...openers] = screen.getAllByRole("button");
  if (!take || openers.length !== 3) throw new Error("ボタンが足りません");
  fireEvent.pointerOver(take);
  expect(load).not.toHaveBeenCalled();
  for (const [index, opener] of openers.entries()) {
    fireEvent.pointerOver(opener);
    expect(load).toHaveBeenCalledTimes(index + 1);
  }
  // 札がもうあれば、札が自分で読む。
  rerender(<Board enabled={false} />);
  fireEvent.pointerOver(openers[0] as HTMLElement);
  expect(load).toHaveBeenCalledTimes(3);
});

it("入力欄の部品だけ読めないとき、読むだけの札には押せない案内を出さず、届いている文を出す", async () => {
  stubPrdApi(prdResponseFixture());
  vi.spyOn(outcomePrdSections, "loaded").mockReturnValue(null);
  vi.spyOn(outcomePrdSections, "load").mockRejectedValue(
    new Error("ChunkLoadError"),
  );
  const { fake, onViewChange } = renderCard({ inlineEditable: false });
  const card = await screen.findByRole("region", { name: "企画書" });
  await vi.waitFor(() =>
    expect(within(card).queryByRole("alert", { hidden: true })).toBeNull(),
  );
  act(() => fake.text("users").insert(0, "通勤する人"));
  fireEvent.click(await within(card).findByText("通勤する人"));
  expect(onViewChange).toHaveBeenLastCalledWith("side");
});
