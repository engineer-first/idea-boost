import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { expect, it, onTestFinished, vi } from "vitest";
import type { RoomStartChoice } from "@/contracts/room-start-choice";
import { useRoomStartChoice } from "../logic/room-start-choice";
import { WIDE_HOME_QUERY } from "../logic/use-wide-home";
import { RoomStartChoiceProvider } from "./room-start-choice-provider";
import {
  ROOM_START_SAMPLE_LAST_SCENE_MS,
  ROOM_START_SAMPLE_SCENE_MS,
  RoomStartSample,
} from "./room-start-sample";

function Choose({
  choice,
  children,
}: {
  choice: RoomStartChoice;
  children: ReactNode;
}) {
  const { setChoice } = useRoomStartChoice();
  useEffect(() => setChoice(choice), [choice, setChoice]);
  return children;
}

function renderSample(choice: RoomStartChoice = "thorough") {
  return render(
    <RoomStartChoiceProvider>
      <Choose choice={choice}>
        <RoomStartSample />
      </Choose>
    </RoomStartChoiceProvider>,
  );
}

const picture = () =>
  screen.getByRole("img", { name: "これからすることとできあがりの例" });
const scene = () => picture().getAttribute("data-scene");

function reduceMotion(reduced: boolean, wide = false) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches:
          (reduced && query === "(prefers-reduced-motion: reduce)") ||
          (wide && query === WIDE_HOME_QUERY),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

it("課題からアイデアまでの盤面を、ステップの順に静かに送る", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false);
  renderSample();
  expect(scene()).toBe("1-1");
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(scene()).toBe("1-2");
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(scene()).toBe("1-3");
  // 予告の帯や操作のボタンは出さない。
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByTestId("advance-notice-band")).toBeNull();
});

it("動きを減らす設定では送らず、最初のフェーズの決定の盤面で止める", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(true);
  renderSample();
  expect(scene()).toBe("1-5");
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS * 3));
  expect(scene()).toBe("1-5");
});

it("マインドマップは、テーマから枝を伸ばした盤面を見せる", () => {
  renderSample("mind-map");
  expect(picture()).toHaveAttribute("data-shape", "mindmap");
  expect(picture()).toHaveTextContent("新しい機能");
});

it("フリーボードは流れを決めずに付箋を散らす", () => {
  renderSample("free-board");
  expect(picture()).toHaveAttribute("data-shape", "free");
  expect(picture()).toHaveTextContent("チェック表を貼る");
});

it("最後のステップまで 1 周送ったら、最後の決定の盤面で止まる", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false);
  renderSample("quick");
  const steps = picture().getAttribute("data-steps")?.split(" ") ?? [];
  for (let step = 1; step < steps.length + 3; step += 1)
    act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(scene()).toBe(steps.at(-1));
  expect(scene()).toBe("3-5");
});

it("プリセットを変えてすぐ戻しても、最初のステップから見せる", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false);
  const view = renderSample("thorough");
  for (let step = 0; step < 3; step += 1)
    act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(scene()).toBe("1-4");
  view.rerender(
    <RoomStartChoiceProvider>
      <Choose choice="quick">
        <RoomStartSample />
      </Choose>
    </RoomStartChoiceProvider>,
  );
  view.rerender(
    <RoomStartChoiceProvider>
      <Choose choice="thorough">
        <RoomStartSample />
      </Choose>
    </RoomStartChoiceProvider>,
  );
  expect(scene()).toBe("1-1");
});

it("盤面のそばに、いま見せているステップの名前を出し、絵と一緒に切り替える", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false);
  renderSample();
  expect(screen.getByText("自分の課題（個人）")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(screen.getByText("課題共有")).toBeInTheDocument();
  expect(screen.queryByText("自分の課題（個人）")).toBeNull();
  // フェーズの題（課題整理など）は添えない。何の名前か伝わらなかった（2026-12-10）。
  expect(screen.queryByText("課題整理")).toBeNull();
});

it("流れを持たないフリーボードには、ステップの名前を出さない", () => {
  reduceMotion(false);
  const view = renderSample("free-board");
  expect(view.container.textContent).toBe(picture().textContent);
});

it("課題からアイデアまでは、問いの共有の次に問いのグループ化の盤面を見せ、その次が投票", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false);
  renderSample();
  // 1-1 から数えて 7 つ目が問いの共有（2-2）。
  for (let step = 0; step < 6; step += 1)
    act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(screen.getByText("問い共有")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(screen.getByText("グループ化")).toBeInTheDocument();
  expect(picture()).toHaveAttribute("data-scene", "xgroup2");
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(screen.getByText("投票")).toBeInTheDocument();
  expect(picture()).toHaveAttribute("data-scene", "2-3");
});

it("整理を外した流れ（投票だけで決める）には、問いのグループ化の盤面を出さない", () => {
  reduceMotion(false);
  renderSample("quick");
  expect(picture().getAttribute("data-steps")).not.toContain("xgroup2");
});

// PC の幅（ホームの盤面が画面いっぱいになる幅）では、流れの全体と「今ここ」を表で見せる。
const current = (view: { container: HTMLElement }) =>
  view.container
    .querySelector("[data-step][data-current]")
    ?.getAttribute("data-step");

it("PC の幅では最後のステップの後に最初へ戻ってくり返し、表の「今ここ」が絵と一緒に動く", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(false, true);
  const view = renderSample("ideas-only");
  const steps = picture().getAttribute("data-steps")?.split(" ") ?? [];
  for (const step of steps) {
    expect(scene()).toBe(step);
    expect(current(view)).toBe(step);
    if (step !== steps.at(-1))
      act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  }
  // 最後の決定は、はんこを見終わるまで長めに見せる。
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_SCENE_MS));
  expect(scene()).toBe(steps.at(-1));
  act(() =>
    vi.advanceTimersByTime(
      ROOM_START_SAMPLE_LAST_SCENE_MS - ROOM_START_SAMPLE_SCENE_MS,
    ),
  );
  expect(scene()).toBe(steps[0]);
  expect(current(view)).toBe(steps[0]);
});

it("動きを減らす設定では PC の幅でも送らず、表の「今ここ」も決定の盤面に合わせて止める", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  reduceMotion(true, true);
  const view = renderSample();
  act(() => vi.advanceTimersByTime(ROOM_START_SAMPLE_LAST_SCENE_MS * 3));
  expect(scene()).toBe("1-5");
  expect(current(view)).toBe("1-5");
});

it("流れの表は飾りなので、読み上げにも Tab の移動にも出さない", () => {
  reduceMotion(false, true);
  const view = renderSample();
  expect(screen.queryByRole("button")).toBeNull();
  const cells = [...view.container.querySelectorAll("[data-step]")];
  expect(cells).toHaveLength(15);
  for (const cell of cells) expect(cell).toHaveAttribute("tabindex", "-1");
});

it("表のステップを押すと、その盤面へ移る", () => {
  reduceMotion(false, true);
  const view = renderSample();
  const cell = view.container.querySelector('[data-step="3-4"]');
  if (!cell) throw new Error("ドット投票の絵が無い");
  fireEvent.click(cell);
  expect(scene()).toBe("3-4");
  expect(screen.getByText("ドット投票")).toBeInTheDocument();
});

it("表は選んだ流れにあるフェーズだけを並べ、流れの無い形には出さない", () => {
  reduceMotion(false, true);
  const phases = (view: { container: HTMLElement }) =>
    [...view.container.querySelectorAll("[data-phase]")].map(
      (row) => row.textContent,
    );
  const all = renderSample();
  expect(phases(all)).toEqual(["課題", "問い", "アイデア"]);
  all.unmount();
  const ideas = renderSample("ideas-only");
  expect(phases(ideas)).toEqual(["アイデア"]);
  ideas.unmount();
  expect(phases(renderSample("mind-map"))).toEqual([]);
});
