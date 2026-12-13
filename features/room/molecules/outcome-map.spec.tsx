import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { OutcomeMap } from "./outcome-map";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));
const capture = vi.mocked(captureAnalyticsEvent);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const outcome = { issue: "課題A", hmw: "問いB", idea: "案C" };

it("決めた課題・問い・アイデアを段の順に並べる", () => {
  render(<OutcomeMap outcome={outcome} />);
  const map = screen.getByRole("region", { name: "まとめマップ" });
  const levels = within(map).getAllByRole("listitem");
  expect(levels.map((level) => level.textContent)).toEqual([
    expect.stringContaining("課題A"),
    expect.stringContaining("問いB"),
    expect.stringContaining("案C"),
  ]);
});

it("課題・問いを決めていない部屋は、採用したアイデアだけを出す", () => {
  render(<OutcomeMap outcome={{ issue: null, hmw: null, idea: "案C" }} />);
  const map = screen.getByRole("region", { name: "まとめマップ" });
  expect(within(map).getAllByRole("listitem")).toHaveLength(1);
  expect(within(map).queryByText("決定した課題")).not.toBeInTheDocument();
});

it("盤面のまとめマップは、描いたらほかに出た案の読み込みを頼む（押す前に、案の無い段を分けておく）", () => {
  const onLoad = vi.fn();
  render(
    <OutcomeMap
      outcome={outcome}
      variant="board"
      alternatives={{ status: "idle", data: null, onLoad }}
    />,
  );
  expect(onLoad).toHaveBeenCalledTimes(1);
});

it("成果の画面のまとめマップは、見えたときに一度だけほかに出た案の読み込みを頼む", () => {
  let notify: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const onLoad = vi.fn();
  render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{ status: "idle", data: null, onLoad }}
    />,
  );
  expect(onLoad).not.toHaveBeenCalled();
  act(() => notify?.([{ isIntersecting: true }]));
  expect(onLoad).toHaveBeenCalledTimes(1);
});

it("「ほかに出た問い」を押すと、まだ読んでいなければ読み込みを頼み、枝を広げる", () => {
  const onLoad = vi.fn();
  const { rerender } = render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{ status: "idle", data: null, onLoad }}
    />,
  );
  const toggle = screen.getByRole("button", { name: "ほかに出た問い" });
  fireEvent.click(toggle);
  expect(onLoad).toHaveBeenCalledTimes(1);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(capture).toHaveBeenCalledWith("outcome_map_branch_opened", {
    level: "hmw",
  });

  rerender(
    <OutcomeMap
      outcome={outcome}
      alternatives={{
        status: "loaded",
        data: { issue: [], hmw: ["問い2", "問い3"], idea: [] },
        onLoad,
      }}
    />,
  );
  expect(toggle).toHaveAccessibleName("ほかに出た問い（2 件）");
  const branch = screen.getByRole("list", { name: "ほかに出た問い" });
  expect(within(branch).getAllByRole("listitem")).toHaveLength(2);
  expect(within(branch).getByText("問い2")).toBeInTheDocument();

  // たたむと隠れ、読み込みはもう頼まない。
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(
    screen.queryByRole("list", { name: "ほかに出た問い" }),
  ).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(onLoad).toHaveBeenCalledTimes(1);
});

it("ほかに出た案が無い段は、押せる枝を出さない（押しても何も増えない枝を置かない）", () => {
  render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{
        status: "loaded",
        data: { issue: [], hmw: ["問い2"], idea: [] },
        onLoad: vi.fn(),
      }}
    />,
  );
  expect(
    screen.queryByRole("button", { name: /ほかに出たアイデア/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "ほかに出た問い（1 件）" }),
  ).toBeInTheDocument();
});

it("記録の無い場面の段も、押せる枝を出さない", () => {
  render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{
        status: "loaded",
        data: { issue: null, hmw: [], idea: ["案2"] },
        onLoad: vi.fn(),
      }}
    />,
  );
  expect(
    screen.queryByRole("button", { name: /ほかに出た課題/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /ほかに出た問い/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "ほかに出たアイデア（1 件）" }),
  ).toBeInTheDocument();
});

it("読み込みに失敗したら、もう一度読む操作を出す", () => {
  const onLoad = vi.fn();
  render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{ status: "failed", data: null, onLoad }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "ほかに出た課題" }));
  expect(screen.getByRole("alert")).toHaveTextContent("読み込めませんでした");
  expect(onLoad).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "もう一度読む" }));
  expect(onLoad).toHaveBeenCalledTimes(2);
});

it("Markdown でコピーすると、読んだほかの案も入れた入れ子の箇条書きを渡し、持ち出したことを数える", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <OutcomeMap
      outcome={outcome}
      alternatives={{
        status: "loaded",
        data: { issue: [], hmw: ["問い2"], idea: [] },
        onLoad: vi.fn(),
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Markdown でコピー" }));
  expect(await screen.findByRole("status")).toHaveTextContent("コピーしました");
  expect(writeText).toHaveBeenCalledWith(
    expect.stringContaining("  - ほかに出た問い\n    - 問い2"),
  );
  expect(capture).toHaveBeenCalledWith("outcome_map_copied", {
    format: "markdown",
  });
});

it("コピーできなかったら、選んで写せる全文を出す", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
  });
  render(<OutcomeMap outcome={outcome} />);
  fireEvent.click(screen.getByRole("button", { name: "Markdown でコピー" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "コピーできませんでした",
  );
  const textbox = screen.getByRole("textbox", {
    name: "まとめマップの Markdown",
  }) as HTMLTextAreaElement;
  expect(textbox.value).toContain("- 決定した課題：課題A");
});
