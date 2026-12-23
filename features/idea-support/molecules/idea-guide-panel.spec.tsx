import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import appJa from "@/messages/ja/app.json";
import { IdeaGuidePanel } from "./idea-guide-panel";

const guide = appJa.boardIdeaGuide;
const IDEA_GUIDE_HINTS = [
  guide.hint1,
  guide.hint2,
  guide.hint3,
  guide.hint4,
  guide.hint5,
];
const IDEA_GUIDE_EXAMPLES = [
  guide.example1,
  guide.example2,
  guide.example3,
  guide.example4,
  guide.example5,
];

const { captureAnalyticsEvent } = vi.hoisted(() => ({
  captureAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

describe("IdeaGuidePanel", () => {
  it("見出しは問いに答える方法を書くよう促す", () => {
    render(<IdeaGuidePanel onHintSelect={vi.fn()} />);
    expect(screen.getByText("解決する方法を書こう")).toBeVisible();
  });

  it("最初は見出しと押せる書き出しだけを見せ、問いとアイデアの例は補足を開くまで出さない", async () => {
    render(<IdeaGuidePanel onHintSelect={vi.fn()} />);
    expect(
      within(
        screen.getByRole("group", { name: "書き出しを選ぶ" }),
      ).getAllByRole("button"),
    ).toHaveLength(IDEA_GUIDE_HINTS.length);
    const sample = screen.getByText("出かける前に持ち物を通知するアプリ");
    expect(sample).not.toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "ほかの考え方を見る" }),
    );
    expect(sample).toBeVisible();
  });

  it("補足を開いたときだけ考え方の例を表示し、開閉では付箋を作らない", async () => {
    const user = userEvent.setup();
    const onHintSelect = vi.fn();
    render(<IdeaGuidePanel onHintSelect={onHintSelect} />);
    const toggle = screen.getByRole("button", { name: "ほかの考え方を見る" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    for (const example of IDEA_GUIDE_EXAMPLES) {
      expect(screen.queryByText(example)).not.toBeVisible();
    }
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    for (const example of IDEA_GUIDE_EXAMPLES) {
      expect(screen.getByText(example)).toBeVisible();
    }
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(onHintSelect).not.toHaveBeenCalled();
  });

  it.each(IDEA_GUIDE_HINTS)(
    "%sを選ぶと同じ書き出しを一枚分だけ返す",
    async (hint) => {
      const onHintSelect = vi.fn();
      render(<IdeaGuidePanel onHintSelect={onHintSelect} />);
      await userEvent.click(screen.getByRole("button", { name: hint }));
      expect(onHintSelect).toHaveBeenCalledExactlyOnceWith(hint);
    },
  );

  it("作成できないときも補足は読めるが、どの書き出しも選べない", async () => {
    const onHintSelect = vi.fn();
    render(<IdeaGuidePanel disabled onHintSelect={onHintSelect} />);
    for (const hint of IDEA_GUIDE_HINTS) {
      const button = screen.getByRole("button", { name: hint });
      expect(button).toBeDisabled();
      await userEvent.click(button);
    }
    await userEvent.click(
      screen.getByRole("button", { name: "ほかの考え方を見る" }),
    );
    expect(screen.getByText(IDEA_GUIDE_EXAMPLES[0])).toBeVisible();
    expect(onHintSelect).not.toHaveBeenCalled();
  });

  it("書き出しを押した数を、何番目の書き出しかだけで数える（入れた文は送らない）", async () => {
    captureAnalyticsEvent.mockClear();
    render(<IdeaGuidePanel onHintSelect={vi.fn()} />);
    await userEvent.click(
      within(
        screen.getByRole("group", { name: "書き出しを選ぶ" }),
      ).getAllByRole("button")[1] as HTMLElement,
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "writing_hint_used",
      { hint: "idea-starter", action: "pick", starter: "hint-2" },
    );
  });
});
