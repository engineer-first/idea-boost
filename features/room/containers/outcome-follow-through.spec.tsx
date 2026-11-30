import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    await screen.findByText("12月7日(月)になったら、山田さんが5人に聞く"),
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

it("ほかの人が別のカードを保存していたら、最新の版で1回だけ保存し直す", async () => {
  const current = followThroughResponseFixture({ revision: 3 });
  const latest = followThroughResponseFixture({
    revision: 4,
    plan: { ...current.plan, checkIn: { date: null, spreadTo: "学生課" } },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(
      Response.json({ error: "conflict", latest }, { status: 409 }),
    )
    .mockImplementation(async () => Response.json({ ...latest, revision: 5 }));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeFollowThrough roomId="room" />);
  fireEvent.click(
    (await screen.findAllByRole("radio", { name: "やった" }))[0] as HTMLElement,
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(bodyOf(fetch.mock.calls[1]).revision).toBe(3);
  expect(bodyOf(fetch.mock.calls[2]).revision).toBe(4);
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("next_step_saved", {
    section: "steps",
  });
});

it("同じカードが先に保存されていたら上書きせず、最新を見せて知らせる", async () => {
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
  fireEvent.click(
    screen.getAllByRole("button", { name: "保存する" })[1] as HTMLElement,
  );
  expect(
    await screen.findByText(/ほかの参加者が同じカードを先に保存しました/),
  ).toBeVisible();
  expect(screen.getByLabelText("合格ライン")).toHaveValue("10人中7人");
  expect(fetch).toHaveBeenCalledTimes(2);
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
  expect(await screen.findByText(/山田さんが/)).toBeVisible();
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
