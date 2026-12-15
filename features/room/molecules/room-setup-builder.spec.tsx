import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { recommendedFlowSteps } from "@/contracts/flow-steps";
import { DEFAULT_ROOM_SETUP, type RoomSetup } from "@/contracts/room-setup";
import {
  fitStepMinutes,
  roomSetupTotalMinutes,
} from "../logic/fit-step-minutes";
import { RoomSetupBuilder } from "./room-setup-builder";

// 作成のフォームに載せる設定一式（name="setup" の JSON）を読む。
function current(container: HTMLElement): RoomSetup {
  const field = container.querySelector<HTMLInputElement>(
    'input[name="setup"]',
  );
  return JSON.parse(field?.value ?? "null");
}

describe("自分で流れを組み立てる", () => {
  it("渡した設定から始め、作成のフォームに設定一式を載せる。ルームの中の進み方の説明は出さない", () => {
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    expect(current(container)).toEqual(DEFAULT_ROOM_SETUP);
    expect(screen.queryByText(/だれでも/)).toBeNull();
  });

  it("ステップを外し、時間を変え、アイデアから始めると、載せる設定に入る", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /1-3.*を外す/ }));
    const minutes = screen.getByRole("spinbutton", {
      name: /1-1.*の時間（分）/,
    });
    await user.clear(minutes);
    await user.type(minutes, "4{Enter}");
    expect(current(container)).toMatchObject({
      skippedSteps: ["1-3"],
      stepMinutes: { "1-1": 4 },
    });
    fireEvent.click(screen.getByRole("radio", { name: "アイデアだけ出す" }));
    expect(current(container).startPhase).toBe(3);
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    expect(current(container)).toMatchObject({
      startPhase: 1,
      boardMode: "flow",
    });
  });

  it("フリーボードにすると、付箋の形も選べて載せる設定に入る", () => {
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "フリーボード" }));
    const styles = screen.getByRole("group", { name: "付箋の形" });
    fireEvent.click(within(styles).getByRole("radio", { name: /ふきだし/ }));
    expect(current(container)).toMatchObject({
      boardMode: "free",
      noteStyle: "bubble",
    });
  });

  it("「全体を 30 分に合わせる」で、通るステップの時間を合計 30 分にそろえる。フリーボードでは出さない", () => {
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    const fit = screen.getByRole("group", { name: "全体の時間を合わせる" });
    fireEvent.click(within(fit).getByRole("button", { name: "30分" }));
    expect(roomSetupTotalMinutes(current(container))).toBe(30);
    expect(screen.getByTestId("lobby-flow-guide")).toHaveTextContent(
      "3フェーズ・約30分",
    );
    // 続けて押しても、最初の比率から合わせ直す（丸めの誤差をためない）。
    fireEvent.click(within(fit).getByRole("button", { name: "15分" }));
    fireEvent.click(within(fit).getByRole("button", { name: "60分" }));
    expect(current(container).stepMinutes).toEqual(
      fitStepMinutes(DEFAULT_ROOM_SETUP, 60),
    );
    fireEvent.click(screen.getByRole("radio", { name: "フリーボード" }));
    expect(
      screen.queryByRole("group", { name: "全体の時間を合わせる" }),
    ).toBeNull();
  });
});

// 組み立てる画面でも、共有と決定の間のステップを並べ替えられる（ADR 0045）。
describe("組み立てる流れのステップを並べ替える", () => {
  const row = (container: HTMLElement, key: string) => {
    const found = container.querySelector<HTMLElement>(
      `li[data-flow-step="${key}"]`,
    );
    if (!found) throw new Error(`${key} の行が無い`);
    return found;
  };
  const ids = (setup: RoomSetup) =>
    setup.steps?.filter((step) => step.phase === 1).map((step) => step.id);

  it("Alt＋↑で動かした並びを載せ、外した後も並びを保ち、おすすめの並びに戻すと外したステップを持たないおすすめの並びになる", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    row(container, "1-4").focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(ids(current(container))).toEqual([
      "1-1",
      "1-2",
      "1-4",
      "1-3",
      "1-5",
    ]);
    fireEvent.click(screen.getByRole("button", { name: /3-3.*を外す/ }));
    expect(current(container)).toMatchObject({ skippedSteps: ["3-3"] });
    expect(ids(current(container))).toEqual([
      "1-1",
      "1-2",
      "1-4",
      "1-3",
      "1-5",
    ]);
    fireEvent.click(
      screen.getByRole("button", { name: "おすすめの並びに戻す" }),
    );
    expect(current(container).steps).toEqual(recommendedFlowSteps(1));
    expect(current(container).skippedSteps).toEqual([]);
  });

  it("始めるフェーズを変えると、並べ替えをやめる", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <RoomSetupBuilder name="setup" initial={DEFAULT_ROOM_SETUP} />,
    );
    row(container, "1-4").focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    fireEvent.click(screen.getByRole("radio", { name: "アイデアだけ出す" }));
    expect(current(container).steps).toBeUndefined();
    expect(current(container).startPhase).toBe(3);
  });

  it("課題からアイデアまでに戻すと、問いのグループ化を持つ並びに戻る。課題のグループ化を外した流れには足さない", () => {
    const { container, unmount } = render(
      <RoomSetupBuilder
        name="setup"
        initial={{ ...DEFAULT_ROOM_SETUP, startPhase: 3 }}
      />,
    );
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    expect(current(container).steps).toEqual(recommendedFlowSteps(1));
    unmount();
    const quick = render(
      <RoomSetupBuilder
        name="setup"
        initial={{
          ...DEFAULT_ROOM_SETUP,
          startPhase: 3,
          skippedSteps: ["1-3"],
        }}
      />,
    );
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    expect(current(quick.container).steps).toBeUndefined();
  });
});
