import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { OutcomeBreakDialog } from "./outcome-break-dialog";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(captureAnalyticsEvent).mockClear();
});

const base = {
  idea: "駅までの屋根マップ",
  started: { mockup: false, prd: false },
  onSelect: vi.fn(),
  onClose: vi.fn(),
};

it("「一区切り！」と決まったアイデア、次の道 3 つと「盤面を見る」を 1 枚で出す", () => {
  render(<OutcomeBreakDialog {...base} open />);
  const dialog = screen.getByRole("dialog", { name: "一区切り！" });
  expect(within(dialog).getByText("駅までの屋根マップ")).toBeVisible();
  for (const name of ["持って帰る", "モックアップを考える", "PRD を作る"])
    expect(within(dialog).getByRole("button", { name })).toBeVisible();
  expect(
    within(dialog).getByRole("button", { name: "盤面を見る" }),
  ).toBeVisible();
});

it("道をキーボードで選ぶと、その道を知らせる", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<OutcomeBreakDialog {...base} open onSelect={onSelect} />);
  screen.getByRole("button", { name: "PRD を作る" }).focus();
  await user.keyboard("{Enter}");
  expect(onSelect).toHaveBeenCalledWith("prd");
});

it("Escape でも「盤面を見る」でも閉じる", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const { rerender } = render(
    <OutcomeBreakDialog {...base} open onClose={onClose} />,
  );
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<OutcomeBreakDialog {...base} open onClose={onClose} />);
  await user.click(screen.getByRole("button", { name: "盤面を見る" }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("ほかの人が始めた道には小さな見本を添える", () => {
  render(
    <OutcomeBreakDialog
      {...base}
      open
      started={{ mockup: true, prd: false }}
    />,
  );
  const mockup = screen.getByRole("button", { name: /モックアップを考える/ });
  expect(mockup.querySelector("[data-path-thumb]")).not.toBeNull();
  const prd = screen.getByRole("button", { name: "PRD を作る" });
  expect(prd.querySelector("[data-path-thumb]")).toBeNull();
});

it("つながっていない間は、持って帰る以外の道を押せない", () => {
  render(<OutcomeBreakDialog {...base} open disabled />);
  expect(screen.getByRole("button", { name: "持って帰る" })).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "モックアップを考える" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "PRD を作る" })).toBeDisabled();
});

it("PRD ができた後は、PRD の道を盤面の地図と同じ「PRD を開く」と呼ぶ", () => {
  render(
    <OutcomeBreakDialog
      {...base}
      open
      started={{ mockup: false, prd: true }}
    />,
  );
  expect(screen.getByRole("button", { name: /PRD を開く/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: /PRD を作る/ })).toBeNull();
});

describe("一区切りの札の計測", () => {
  it("出たら 1 度だけ数え、閉じて開き直しても数え直さない", () => {
    const { rerender } = render(<OutcomeBreakDialog {...base} open={false} />);
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
    rerender(<OutcomeBreakDialog {...base} open />);
    rerender(<OutcomeBreakDialog {...base} open={false} />);
    rerender(<OutcomeBreakDialog {...base} open />);
    expect(
      vi
        .mocked(captureAnalyticsEvent)
        .mock.calls.filter(([event]) => event === "outcome_break_shown"),
    ).toEqual([["outcome_break_shown", {}]]);
  });

  it("押した道の種類と、閉じたことを送る（アイデアの文は送らない）", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<OutcomeBreakDialog {...base} open />);
    await user.click(screen.getByRole("button", { name: "持って帰る" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_break_chosen", {
      path: "take",
    });
    rerender(<OutcomeBreakDialog {...base} open />);
    await user.click(screen.getByRole("button", { name: "盤面を見る" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_break_chosen", {
      path: "close",
    });
    expect(
      JSON.stringify(vi.mocked(captureAnalyticsEvent).mock.calls),
    ).not.toContain(base.idea);
  });
});
