import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: mocks.capture,
}));
vi.mock("../logic/saved-room-flow-actions", () => ({
  loadSavedRoomFlows: mocks.load,
  saveRoomFlow: mocks.save,
  deleteSavedRoomFlow: mocks.remove,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

import {
  RoomFlowBuilder,
  SavedRoomFlowBase,
  SavedRoomFlows,
} from "./saved-room-flows";

const ME = "11111111-1111-4111-8111-111111111111";
const FLOW = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "定例の30分",
  setup: { ...DEFAULT_ROOM_SETUP, skippedSteps: ["1-3" as const] },
  createdAt: 1,
};

beforeEach(() => vi.resetAllMocks());

describe("ホームの残した流れ", () => {
  it("本人の残した流れを、時間つきで組み立ての画面へのリンクとして並べる", async () => {
    mocks.load.mockResolvedValue({ ok: true, flows: [FLOW] });
    render(<SavedRoomFlows currentUserId={ME} href="/home/flow" />);
    const link = await screen.findByRole("link", { name: /定例の30分/ });
    expect(link).toHaveAttribute("href", `/home/flow?flow=${FLOW.id}`);
    expect(link).toHaveTextContent(/\d+分/);
    expect(mocks.load).toHaveBeenCalledWith(ME);
  });

  it("残した流れが無ければ何も出さず、読めなければそれだけを伝える", async () => {
    mocks.load.mockResolvedValue({ ok: true, flows: [] });
    const { container, unmount } = render(
      <SavedRoomFlows currentUserId={ME} href="/home/flow" />,
    );
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();
    mocks.load.mockResolvedValue({ ok: false, error: "x" });
    render(<SavedRoomFlows currentUserId={ME} href="/home/flow" />);
    expect(
      await screen.findByText("残した流れを読めませんでした。"),
    ).toBeInTheDocument();
  });
});

describe("組み立ての画面で残す", () => {
  it("今の設定一式を、本人の流れとして残す", async () => {
    mocks.save.mockResolvedValue({ ok: true, flow: FLOW });
    render(<RoomFlowBuilder currentUserId={ME} initial={FLOW.setup} />);
    fireEvent.change(
      screen.getByRole("textbox", { name: "この流れに名前をつけて残す" }),
      { target: { value: "定例の30分" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "残す" }));
    // 組み立ての一覧にも、外した・足したを知らせる欄（status）がある。
    expect(
      await screen.findByText(/「定例の30分」を残しました/),
    ).toHaveAttribute("role", "status");
    expect(mocks.save).toHaveBeenCalledWith({
      expectedPrincipal: ME,
      operationId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "定例の30分",
      setup: FLOW.setup,
    });
    // 残せたことだけを数える。名前や設定は送らない。
    expect(mocks.capture).toHaveBeenCalledWith("room_flow_saved", {});
  });
});

describe("残せたか分からないときの押し直し", () => {
  it("残せるまでは同じ操作として送り、残した後は別の操作にする", async () => {
    mocks.save
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: false, error: "確かめられませんでした。" })
      .mockResolvedValue({ ok: true, flow: FLOW });
    render(<RoomFlowBuilder currentUserId={ME} initial={FLOW.setup} />);
    const input = screen.getByRole("textbox", {
      name: "この流れに名前をつけて残す",
    });
    const button = screen.getByRole("button", { name: "残す" });
    fireEvent.change(input, { target: { value: "定例の30分" } });
    for (let press = 1; press <= 2; press += 1) {
      fireEvent.click(button);
      await screen.findByRole("alert");
      await vi.waitFor(() => expect(button).toBeEnabled());
      expect(mocks.save).toHaveBeenCalledTimes(press);
    }
    fireEvent.click(button);
    await screen.findByText(/「定例の30分」を残しました/);
    fireEvent.change(input, { target: { value: "定例の30分" } });
    fireEvent.click(button);
    await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(4));
    const ids = mocks.save.mock.calls.map(([sent]) => sent.operationId);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids.slice(0, 3)).size).toBe(1);
    expect(ids[3]).not.toBe(ids[0]);
  });
});

describe("残した流れを消す", () => {
  it("確認のダイアログで確かめてから消し、消したことを知らせる。組み立て中の画面はそのまま", async () => {
    window.history.replaceState(null, "", `/home/flow?flow=${FLOW.id}`);
    mocks.remove.mockResolvedValue({ ok: true });
    render(<SavedRoomFlowBase currentUserId={ME} flow={FLOW} />);
    fireEvent.click(screen.getByRole("button", { name: "この流れを消す" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "「定例の30分」を消しますか？",
    });
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "消す" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("「定例の30分」を消しました");
    await vi.waitFor(() => expect(status).toHaveFocus());
    expect(mocks.remove).toHaveBeenCalledWith({
      expectedPrincipal: ME,
      id: FLOW.id,
    });
    // 読み直さずに、URL からだけ残した流れを外す。
    expect(window.location.search).toBe("");
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "この流れを消す" })).toBeNull();
  });

  it("やめると消さない。消せなかったら理由を出し、通信の失敗でも伝える", async () => {
    mocks.remove.mockResolvedValueOnce({
      ok: false,
      error: "流れが見つかりませんでした。",
    });
    render(<SavedRoomFlowBase currentUserId={ME} flow={FLOW} />);
    fireEvent.click(screen.getByRole("button", { name: "この流れを消す" }));
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "この流れを消す" }));
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "流れが見つかりませんでした。",
    );
    mocks.remove.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("消せませんでした"),
    );
  });
});
