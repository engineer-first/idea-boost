import { act, render, screen } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { expect, it, onTestFinished, vi } from "vitest";
import type { RoomStartChoice } from "@/contracts/room-recipes";
import { useRoomStartChoice } from "../logic/room-start-choice";
import { RoomStartChoiceProvider } from "./room-start-choice-provider";
import {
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
  render(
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

function reduceMotion(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: reduced && query === "(prefers-reduced-motion: reduce)",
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

it("マインドマップとフリーボードは、それぞれの形の盤面を見せる", () => {
  renderSample("mind-map");
  expect(picture()).toHaveAttribute("data-shape", "mindmap");
  expect(picture()).toHaveTextContent("新しい機能");
});

it("フリーボードは流れを決めずに付箋を散らす", () => {
  renderSample("free-board");
  expect(picture()).toHaveAttribute("data-shape", "free");
  expect(picture()).toHaveTextContent("チェック表を貼る");
});
