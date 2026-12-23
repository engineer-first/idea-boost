import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import appJa from "@/messages/ja/app.json";
import { IdeaMapSettingsPicker } from "./idea-map-settings-picker";

vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => "ja",
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: "ja",
        messages: { app: appJa },
        namespace: namespace as never,
      }),
  };
});

function setup(settings: IdeaMapSettings = DEFAULT_IDEA_MAP_SETTINGS) {
  const onChange = vi.fn();
  render(<IdeaMapSettingsPicker settings={settings} onChange={onChange} />);
  return { onChange, user: userEvent.setup() };
}

describe("2軸マップの設定を選ぶ", () => {
  it("いまの軸の名前を入口に出す", () => {
    setup();
    expect(
      screen.getByRole("button", { name: /価値.*実現のしやすさ/ }),
    ).toBeInTheDocument();
  });

  it("入口の読み上げ名は、見えている文字を矢印も含めて見える順で含む", () => {
    setup();
    // axe の label-content-name-mismatch（WCAG 2.5.3）は、名前の括弧書き（全角も）を
    // 除いてから見えている文字と比べる。括弧の中に入れると含まれない扱いになる。
    const trigger = screen.getByTestId("idea-map-settings-trigger");
    const visible = (trigger.textContent ?? "").replace(/\s+/g, " ").trim();
    expect(visible).toBe("↑ 価値 × → 実現のしやすさ");
    expect(trigger).toHaveAccessibleName(
      `2軸の軸と背景を変える、いま：${visible}`,
    );
  });

  it("候補を押すと、背景はそのままで軸の名前を送る", async () => {
    const { onChange, user } = setup({ axisLabels: null, background: "plain" });
    await user.click(screen.getByRole("button", { name: /価値/ }));
    await user.click(screen.getByRole("radio", { name: /効果.*手軽さ/ }));
    expect(onChange).toHaveBeenCalledWith({
      axisLabels: { y: "効果", x: "手軽さ" },
      background: "plain",
    });
  });

  it("自分で書いた軸の名前を送る。空のままでは送れない", async () => {
    const { onChange, user } = setup();
    await user.click(screen.getByRole("button", { name: /価値/ }));
    await user.click(screen.getByRole("radio", { name: "自分で書く" }));
    const apply = screen.getByRole("button", { name: "決める" });
    expect(apply).toBeDisabled();
    await user.type(
      screen.getByRole("textbox", { name: "縦の軸" }),
      "おいしさ",
    );
    await user.type(screen.getByRole("textbox", { name: "横の軸" }), " 安さ ");
    await user.click(apply);
    expect(onChange).toHaveBeenCalledWith({
      axisLabels: { y: "おいしさ", x: "安さ" },
      background: "grid",
    });
  });

  it("背景の型を押すと、軸はそのままで背景を送る", async () => {
    const custom = {
      axisLabels: { y: "効果", x: "手軽さ" },
      background: "grid",
    } as const;
    const { onChange, user } = setup(custom);
    await user.click(screen.getByRole("button", { name: /効果/ }));
    expect(screen.getByRole("radio", { name: "方眼" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "十字" }));
    expect(onChange).toHaveBeenCalledWith({ ...custom, background: "cross" });
  });

  it("変えられないときは開けない", () => {
    render(
      <IdeaMapSettingsPicker
        settings={DEFAULT_IDEA_MAP_SETTINGS}
        onChange={vi.fn()}
        disabled
      />,
    );
    expect(screen.getByRole("button", { name: /価値/ })).toBeDisabled();
  });
});
