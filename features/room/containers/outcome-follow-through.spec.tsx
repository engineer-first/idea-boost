import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  emptyFollowThroughResponseFixture,
  followThroughResponseFixture,
} from "@/contracts/outcome-follow-through.fixture";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { OutcomeFollowThrough } from "./outcome-follow-through";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}));

beforeEach(() => {
  window.history.replaceState(null, "", "/completed-rooms/room");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(captureAnalyticsEvent).mockClear();
});

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string);
}

it("次の一歩が無いと責めずに分かる表示を出し、誰・いつ・何をを足して保存する", async () => {
  const empty = emptyFollowThroughResponseFixture();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...empty,
        revision: 1,
        plan: {
          ...empty.plan,
          steps: JSON.parse(init.body as string).value,
        },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  expect(
    await screen.findByText(/次の一歩はまだ決まっていません/),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText("誰が"), {
    target: { value: "山田" },
  });
  fireEvent.change(screen.getByLabelText("いつ"), {
    target: { value: "2026-12-07" },
  });
  fireEvent.change(screen.getByLabelText("何をする"), {
    target: { value: "5人に聞く" },
  });
  fireEvent.click(screen.getByRole("button", { name: "一歩を足す" }));
  expect(
    await screen.findByText("12月7日(月)になったら、山田が5人に聞く"),
  ).toBeVisible();
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    section: "steps",
    revision: 0,
    value: [
      {
        owner: "山田",
        action: "5人に聞く",
        due: "2026-12-07",
        status: "planned",
      },
    ],
  });
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("next_step_saved", {
    section: "steps",
  });
  // 本文は計測に渡さない。
  expect(
    JSON.stringify(vi.mocked(captureAnalyticsEvent).mock.calls),
  ).not.toContain("5人に聞く");
});

it("ほかの人が一歩を足していても、自分の変更を最新の一覧に当て直して両方残す", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const [first, second] = current.plan.steps;
  const added = {
    ...second,
    id: "9d3a1c2b-7e6f-4a5b-8c9d-0e1f2a3b4c5d",
    owner: "鈴木",
  };
  const latest = followThroughResponseFixture({
    revision: 4,
    plan: { ...current.plan, steps: [first, second, added] },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    )
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...latest,
        revision: 5,
        plan: { ...latest.plan, steps: JSON.parse(init.body as string).value },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const group = await screen.findByRole("group", {
    name: `「${first.action}」の進み具合`,
  });
  const done = within(group).getByRole("button", { name: "やった" });
  done.focus();
  fireEvent.click(done);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({ revision: 3 });
  expect(bodyOf(fetch.mock.calls[2])).toMatchObject({
    revision: 4,
    value: [{ ...first, status: "done" }, second, added],
  });
  expect(await screen.findByText(/鈴木が/)).toBeVisible();
  expect(done).toHaveAttribute("aria-pressed", "true");
  expect(done).toHaveFocus();
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("next_step_saved", {
    section: "steps",
  });
});

it("一歩を足す欄は、ほかの人と重なっても入力を残して足す", async () => {
  const empty = emptyFollowThroughResponseFixture();
  const others = followThroughResponseFixture({ revision: 1 }).plan.steps;
  const latest = {
    ...empty,
    revision: 1,
    plan: { ...empty.plan, steps: others },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    )
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...latest,
        revision: 2,
        plan: { ...latest.plan, steps: JSON.parse(init.body as string).value },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.change(await screen.findByLabelText("誰が"), {
    target: { value: "田中" },
  });
  fireEvent.change(screen.getByLabelText("何をする"), {
    target: { value: "紙で試す" },
  });
  fireEvent.click(screen.getByRole("button", { name: "一歩を足す" }));
  expect(await screen.findByText(/田中が紙で試す/)).toBeVisible();
  expect(bodyOf(fetch.mock.calls[2]).value).toHaveLength(3);
  expect(screen.getByLabelText("誰が")).toHaveValue("");
});

it("同じカードが先に保存されていたら上書きせず、書きかけを残してカードの近くで知らせる", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const latest = followThroughResponseFixture({
    revision: 4,
    plan: {
      ...current.plan,
      testCard: { ...current.plan.testCard, threshold: "10人中7人" },
    },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.change(await screen.findByLabelText("合格ライン"), {
    target: { value: "5人中4人" },
  });
  const card = screen.getByRole("region", { name: "テストカード" });
  fireEvent.click(within(card).getByRole("button", { name: "保存する" }));
  expect(
    await within(card).findByText(/ほかの参加者がこのカードを先に保存しました/),
  ).toBeVisible();
  expect(screen.getByLabelText("合格ライン")).toHaveValue("5人中4人");
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(
    within(card).getByRole("button", { name: "最新の内容にする" }),
  );
  expect(screen.getByLabelText("合格ライン")).toHaveValue("10人中7人");
});

it("自分が別のカードを保存して最新を受け取っても、書きかけのカードは消さずに知らせる", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const othersLearning = {
    observation: "Bさんの観察",
    insight: "",
    decision: null,
  };
  const latest = followThroughResponseFixture({
    revision: 4,
    plan: { ...current.plan, learning: othersLearning },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    )
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...latest,
        revision: 5,
        plan: {
          ...latest.plan,
          testCard: JSON.parse(init.body as string).value,
        },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.change(
    await screen.findByLabelText("観察（実際に見たこと・聞いたこと）"),
    { target: { value: "Aさんの書きかけ" } },
  );
  fireEvent.change(screen.getByLabelText("合格ライン"), {
    target: { value: "5人中4人" },
  });
  const testCard = screen.getByRole("region", { name: "テストカード" });
  const save = within(testCard).getByRole("button", { name: "保存する" });
  save.focus();
  fireEvent.click(save);
  expect(await within(testCard).findByRole("status")).toHaveTextContent(
    "保存しました",
  );
  // 押せない間も disabled にしない（実ブラウザは disabled にした要素からフォーカスを外す）。
  expect(save).toHaveFocus();
  expect(save).not.toBeDisabled();
  expect(save).toHaveAttribute("aria-disabled", "true");
  expect(
    screen.getByLabelText("観察（実際に見たこと・聞いたこと）"),
  ).toHaveValue("Aさんの書きかけ");
  expect(
    within(screen.getByRole("region", { name: "学びカード" })).getByText(
      /ほかの参加者がこのカードを先に保存しました/,
    ),
  ).toBeVisible();
});

it("保存に失敗したら、そのカードの近くで知らせ、書きかけを残す", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(followThroughResponseFixture()))
    .mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const input = await screen.findByLabelText("この作品を誰に広げたいか");
  fireEvent.change(input, { target: { value: "学生課" } });
  const card = screen.getByRole("region", { name: "1 週間後チェックイン" });
  fireEvent.click(within(card).getByRole("button", { name: "保存する" }));
  expect(await within(card).findByRole("alert")).toHaveTextContent(
    "保存できませんでした",
  );
  expect(input).toHaveValue("学生課");
});

it("カレンダーのリンクから戻ったら知らせて数え、印をアドレスから外す", async () => {
  window.history.replaceState(null, "", "/completed-rooms/room?checkin=1");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(followThroughResponseFixture())),
  );
  render(<OutcomeFollowThrough roomId="room" />);
  expect(await screen.findByText(/おかえりなさい/)).toBeVisible();
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("check_in_returned", {});
  expect(window.location.search).toBe("");
});

it("読み込みに失敗したら再読み込みでやり直せる", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(Response.json(followThroughResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.click(await screen.findByRole("button", { name: "再読み込み" }));
  expect(await screen.findByText(/山田が/)).toBeVisible();
});

it("戻るリンクをコピーできないときは、選んでコピーできる欄を出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(followThroughResponseFixture())),
  );
  vi.stubGlobal("navigator", {
    ...navigator,
    clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
  });
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "戻るリンクをコピー" }),
  );
  expect(await screen.findByLabelText("この成果に戻るリンク")).toHaveValue(
    `${window.location.origin}/completed-rooms/room?checkin=1`,
  );
});

it("カレンダーに入れると .ics を保存し、選んだ見返す日を全員に共有する", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...current,
        revision: 4,
        plan: {
          ...current.plan,
          checkIn: JSON.parse(init.body as string).value,
        },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  const createObjectURL = vi.fn().mockReturnValue("blob:ics");
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.change(await screen.findByLabelText("見返す日"), {
    target: { value: "2026-12-14" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "カレンダーに入れる（.ics）" }),
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(click).toHaveBeenCalled();
  const blob = createObjectURL.mock.calls[0][0] as Blob;
  const ics = await blob.text();
  expect(ics).toContain("DTSTART;VALUE=DATE:20261214");
  expect(ics).not.toContain(current.source.idea);
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    section: "check-in",
    value: { date: "2026-12-14" },
  });
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("check_in_scheduled", {
    via: "ics",
  });
  click.mockRestore();
});

it("一歩を保存している間は、ほかの一歩の操作を止めたと見て分かるようにし、送らない", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const [first, second] = current.plan.steps;
  let finish: (response: Response) => void = () => {};
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const firstGroup = await screen.findByRole("group", {
    name: `「${first.action}」の進み具合`,
  });
  fireEvent.click(within(firstGroup).getByRole("button", { name: "やった" }));
  const secondGroup = screen.getByRole("group", {
    name: `「${second.action}」の進み具合`,
  });
  const other = within(secondGroup).getByRole("button", { name: "やめた" });
  await waitFor(() => expect(other).toHaveAttribute("aria-disabled", "true"));
  fireEvent.click(other);
  fireEvent.click(
    screen.getByRole("button", { name: `「${second.action}」を消す` }),
  );
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
  finish(
    Response.json({
      ...current,
      revision: 4,
      plan: {
        ...current.plan,
        steps: [{ ...first, status: "done" }, second],
      },
    }),
  );
  await waitFor(() => expect(other).not.toHaveAttribute("aria-disabled"));
});

it("ほかの人が消した一歩の進み具合を変えようとしたら、反映できなかったことを知らせる", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const [first, second] = current.plan.steps;
  const latest = followThroughResponseFixture({
    revision: 4,
    plan: { ...current.plan, steps: [second] },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const group = await screen.findByRole("group", {
    name: `「${first.action}」の進み具合`,
  });
  fireEvent.click(within(group).getByRole("button", { name: "やった" }));
  const card = screen.getByRole("region", { name: "次の一歩カード" });
  expect(await within(card).findByRole("alert")).toHaveTextContent(
    "この操作は反映できませんでした",
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(new RegExp(first.action))).not.toBeInTheDocument();
});

it("一歩は確かめてから消し、やめたら送らない", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const [first, second] = current.plan.steps;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...current,
        revision: 4,
        plan: { ...current.plan, steps: JSON.parse(init.body as string).value },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const remove = await screen.findByRole("button", {
    name: `「${first.action}」を消す`,
  });
  fireEvent.click(remove);
  const dialog = await screen.findByRole("alertdialog", {
    name: `「${first.action}」を消しますか？`,
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "消さない" }));
  await waitFor(() =>
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(remove);
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "消す",
    }),
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    section: "steps",
    value: [second],
  });
  await waitFor(() =>
    expect(
      screen.getByRole("heading", { name: "次の一歩カード" }),
    ).toHaveFocus(),
  );
});

it("チェックインの既定の日は書きかけと見なさず、ほかの人が保存した日をそのまま取り込む", async () => {
  const empty = emptyFollowThroughResponseFixture();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockImplementation(async (_url, init: RequestInit) =>
      Response.json({
        ...empty,
        revision: 1,
        plan: {
          ...empty.plan,
          hypothesis: JSON.parse(init.body as string).value,
          // ほかの人が先にチェックインの日を保存していた。
          checkIn: { date: "2026-12-10", spreadTo: "" },
        },
      }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  const card = await screen.findByRole("region", {
    name: "1 週間後チェックイン",
  });
  const date = within(card).getByLabelText("見返す日");
  expect(date).not.toHaveValue("");
  expect(
    within(card).getByRole("button", { name: "保存する" }),
  ).toHaveAttribute("aria-disabled", "true");
  // 仮説を Enter（フォームの送信）で保存すると、最新のチェックインの日が届く。
  const who = screen.getByLabelText("誰の");
  fireEvent.change(who, { target: { value: "1 年生" } });
  fireEvent.submit(who.closest("form") as HTMLFormElement);
  await waitFor(() => expect(date).toHaveValue("2026-12-10"));
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({ section: "hypothesis" });
  expect(
    within(card).queryByText(/ほかの参加者がこのカードを先に保存しました/),
  ).not.toBeInTheDocument();
});
