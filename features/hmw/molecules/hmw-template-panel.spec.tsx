import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HMW_TEMPLATES } from "../logic/hmw-content";
import { HmwTemplatePanel } from "./hmw-template-panel";

const { captureAnalyticsEvent } = vi.hoisted(() => ({
  captureAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

describe("HmwTemplatePanel", () => {
  it("テンプレート5種を表示する", () => {
    render(<HmwTemplatePanel onTemplateSelect={vi.fn()} />);

    for (const template of HMW_TEMPLATES) {
      expect(screen.getByText(template)).toBeInTheDocument();
    }
  });

  it("テンプレートを選ぶと文言つきで onTemplateSelect が呼ばれる", async () => {
    const onTemplateSelect = vi.fn();
    render(<HmwTemplatePanel onTemplateSelect={onTemplateSelect} />);

    await userEvent.click(
      screen.getByRole("button", { name: HMW_TEMPLATES[0] }),
    );
    expect(onTemplateSelect).toHaveBeenCalledWith(HMW_TEMPLATES[0]);
  });

  it("disabled のときはテンプレートボタンが全て無効になる", () => {
    render(<HmwTemplatePanel onTemplateSelect={vi.fn()} disabled />);

    for (const template of HMW_TEMPLATES) {
      expect(screen.getByRole("button", { name: template })).toBeDisabled();
    }
  });

  it("書き出しを押した数を、何番目の書き出しかだけで数える（文言は送らない）", async () => {
    captureAnalyticsEvent.mockClear();
    render(<HmwTemplatePanel onTemplateSelect={vi.fn()} />);
    await userEvent.click(
      screen.getByRole("button", { name: HMW_TEMPLATES[2] }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "writing_hint_used",
      { hint: "hmw-starter", action: "pick", starter: "template-3" },
    );
  });
});
