import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import { AiConnectButton } from "./ai-connect-button";
import { AiConnectProvider } from "./ai-connect-provider";

vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => "en",
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: "en",
        messages: { app: appEn },
        namespace: namespace as never,
      }),
  };
});

const { label, short, narrow } = appEn.aiConnect.entry;

// 音声操作で、見えている文字を言って押せるようにする（WCAG 2.5.3）。
describe("英語の画面の、AI 接続のボタンの名前", () => {
  function renderButton(variant: "header" | "hud" | "inline") {
    render(
      <AiConnectProvider
        fetchConnections={async () => ({
          url: "https://ideaboost.test/api/mcp",
          signInRequired: false,
          connections: [],
        })}
      >
        <AiConnectButton from="board" variant={variant} />
      </AiConnectProvider>,
    );
    return screen.getByRole("button");
  }

  it("盤面の操作欄では、広い幅の文字を名前にし、狭い幅の「AI」もそこに含まれる", () => {
    const button = renderButton("hud");
    expect(button).toHaveAccessibleName(short);
    expect(short).toContain(narrow);
    expect(screen.getByText(narrow)).toBeInTheDocument();
  });

  it("共通ヘッダーでは、広い幅と狭い幅のどちらの文字も名前に使う", () => {
    // jsdom は幅ごとの表示を切り替えないので、両方の文字が名前に並ぶ。
    const button = renderButton("header");
    expect(button).toHaveAccessibleName(new RegExp(`^${label}\\s*${short}$`));
  });

  it("本文の中では、見えている文字がそのまま名前になる", () => {
    expect(renderButton("inline")).toHaveAccessibleName(label);
  });
});
