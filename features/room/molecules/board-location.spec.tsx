import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { BoardLocation } from "./board-location";
import { IdeaMapSettingsProvider } from "./idea-map-settings-context";
import {
  SkippedStepsProvider,
  StartPhaseProvider,
} from "./skipped-steps-context";

type Listener = (event: { matches: boolean }) => void;

function stubWideQuery(initial: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches: initial,
    media: "(width >= 900px)",
    addEventListener: (_: string, listener: Listener) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) =>
      listeners.delete(listener),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
  return {
    widen(): void {
      query.matches = true;
      for (const listener of listeners) listener({ matches: true });
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("現在地カード", () => {
  it("狭い画面で開いたまま広い画面へ変わると、隠れたカードを閉じて Escape を他の操作へ渡す", () => {
    const media = stubWideQuery(false);
    render(<BoardLocation phase={buildPhaseStep(1, 2)} narrowOnly />);
    const trigger = screen.getByTestId("board-location-trigger");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    act(() => media.widen());

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    const escapeKey = new KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    document.dispatchEvent(escapeKey);
    expect(escapeKey.defaultPrevented).toBe(false);
  });

  it("広い画面でも出すカードは、幅が変わっても開いたまま保つ", () => {
    const media = stubWideQuery(false);
    render(<BoardLocation phase={buildPhaseStep(1, 2)} />);
    const trigger = screen.getByTestId("board-location-trigger");
    fireEvent.click(trigger);

    act(() => media.widen());

    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });
});

// 音声操作で、見えている文字を言って押せるようにする（WCAG 2.5.3）。見える文字は幅で変わるので、
// 名前は aria-label で固定せず、ボタンの中身から作る。
describe("現在地ボタンの名前", () => {
  it("見えているフェーズとステップを含み、正式なステップ名と押した結果を足す", () => {
    render(<BoardLocation phase={buildPhaseStep(5, 3)} />);
    const trigger = screen.getByTestId("board-location-trigger");
    expect(trigger).not.toHaveAttribute("aria-label");
    expect(trigger).toHaveAccessibleName(
      /^現在地：\s*③\s*アイデア\s*決定.*（アイデア決定・アイデアを決定）。全体の流れを開く$/,
    );

    fireEvent.click(trigger);
    expect(trigger).toHaveAccessibleName(/全体の流れを閉じる$/);
  });

  it("開始待ちでは、見えている「開始待ち」を含む", () => {
    render(<BoardLocation phase={{ kind: "lobby" }} />);
    expect(screen.getByTestId("board-location-trigger")).toHaveAccessibleName(
      /^現在地：\s*開始待ち\s*。全体の流れを開く$/,
    );
  });
});

describe("開始待ちで軸の名前を変えた部屋", () => {
  it("3-3 の現在地と全体の流れを、選んだ軸の名前で示す", () => {
    render(
      <IdeaMapSettingsProvider
        settings={{
          axisLabels: { y: "効果", x: "手軽さ" },
          background: "grid",
        }}
      >
        <BoardLocation phase={buildPhaseStep(3, 3)} />
      </IdeaMapSettingsProvider>,
    );
    expect(
      screen.getByRole("button", { name: /効果×手軽さで評価/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/価値×実現のしやすさ/)).toBeNull();
  });
});

describe("フリーボードの現在地", () => {
  it("名前だけの札は出さず、3 つのフェーズの流れを開く入口も出さない", () => {
    render(<BoardLocation phase={{ kind: "free" }} />);
    expect(screen.queryByTestId("board-location-slot")).toBeNull();
    expect(screen.queryByText("フリーボード")).toBeNull();
    expect(screen.queryByTestId("board-location-trigger")).toBeNull();
  });
});

describe("アイデアから始めた部屋の現在地", () => {
  it("全体の流れに課題・問いのフェーズを出さない", () => {
    render(
      <StartPhaseProvider startPhase={3}>
        <BoardLocation phase={buildPhaseStep(1, 3)} />
      </StartPhaseProvider>,
    );
    fireEvent.click(screen.getByTestId("board-location-trigger"));
    expect(screen.queryByTestId("board-phase-1")).toBeNull();
    expect(screen.queryByTestId("board-phase-2")).toBeNull();
    expect(screen.getByTestId("board-phase-3")).toBeInTheDocument();
  });
});

// ルームの状態が届く前は、外したステップ・並びが分からない。既定の並びから次のステップや
// 次のステップを出すと、選んだのと違う進み方が一瞬見える（2026-12-12 オーナーの指摘）。
describe("ステップの並びが届く前の現在地", () => {
  it("フェーズだけを出し、ステップの名前・次のステップは描かない", () => {
    render(
      <SkippedStepsProvider skippedSteps={[]} known={false}>
        <BoardLocation phase={buildPhaseStep(1)} />
      </SkippedStepsProvider>,
    );
    const card = screen.getByTestId("board-location-card");
    expect(card).toHaveTextContent("課題");
    expect(card).not.toHaveTextContent("次：");
    expect(screen.getByTestId("board-location-step")).toHaveTextContent(
      /^\s*$/,
    );
  });

  // 既定の並びに無い位置（問いの整理を挟んだ 2-5）は名前を引けず、ある位置も別のステップの名前になりうる。
  it.each([
    [2, 5],
    [2, 3],
  ] as const)(
    "%i-%i の現在地ボタンの読み上げ名は、フェーズと押した結果だけにする",
    (phase, step) => {
      render(
        <SkippedStepsProvider skippedSteps={[]} known={false}>
          <BoardLocation phase={buildPhaseStep(step, phase)} />
        </SkippedStepsProvider>,
      );
      expect(screen.getByTestId("board-location-trigger")).toHaveAccessibleName(
        /^現在地：\s*②\s*問い\s*。全体の流れを開く$/,
      );
    },
  );
});
