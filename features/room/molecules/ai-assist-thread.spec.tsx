import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  answeredStitchAiRequestFixture,
  stitchAiRequestFixture,
} from "@/contracts/ai-requests.fixture";
import { AiAssistThread } from "./ai-assist-thread";

const waiting = stitchAiRequestFixture({
  id: "11111111-1111-4111-8111-111111111111",
  message: "もっと短く",
});
const answered = answeredStitchAiRequestFixture({
  id: "22222222-2222-4222-8222-222222222222",
  message: "画面の数を 3 つに",
  reply: "画面を 3 つに絞りました",
});

function setup(
  props: Partial<Parameters<typeof AiAssistThread>[0]> = {},
): Record<string, ReturnType<typeof vi.fn>> {
  const handlers = {
    onSend: vi.fn(() => true),
    onCancel: vi.fn(),
    onUndo: vi.fn(),
    onConnect: vi.fn(),
  };
  render(
    <AiAssistThread
      listening
      requests={[]}
      disabled={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("自分の AI との壁打ち", () => {
  it("待ち受け中なら、頼みを打って送れる", () => {
    const handlers = setup();
    expect(screen.getByText("自分の AI が待ち受け中")).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: "自分の AI に頼むこと" });
    fireEvent.change(input, { target: { value: "もっと短く" } });
    fireEvent.click(screen.getByRole("button", { name: "頼む" }));
    expect(handlers.onSend).toHaveBeenCalledWith("もっと短く");
    expect(input).toHaveValue("");
  });

  it("つながっていなければ送れず、待ち受けの始め方を開ける", () => {
    const handlers = setup({ listening: false });
    expect(
      screen.getByText("自分の AI はつながっていない"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "自分の AI に頼むこと" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "待ち受けの始め方" }));
    expect(handlers.onConnect).toHaveBeenCalled();
  });

  it("往復を古い順のカードで出し、答えを待つ間は「回答待ち」とやめるを出す", () => {
    const handlers = setup({ requests: [waiting, answered] });
    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0] as HTMLElement).getByText("画面の数を 3 つに"));
    expect(
      within(cards[0] as HTMLElement).getByText("画面を 3 つに絞りました"),
    );
    const last = within(cards[1] as HTMLElement);
    expect(last.getByText("回答待ち")).toBeInTheDocument();
    fireEvent.click(last.getByRole("button", { name: "やめる" }));
    expect(handlers.onCancel).toHaveBeenCalledWith(waiting.id);
  });

  it("答えのカードから、頼む前の文に戻せる", () => {
    const handlers = setup({ requests: [answered] });
    fireEvent.click(screen.getByRole("button", { name: "頼む前の文に戻す" }));
    expect(handlers.onUndo).toHaveBeenCalledWith(answered);
  });

  it("答えを待つ間は、次の頼みを送れない", () => {
    setup({ requests: [waiting] });
    fireEvent.change(
      screen.getByRole("textbox", { name: "自分の AI に頼むこと" }),
      { target: { value: "次の頼み" } },
    );
    expect(screen.getByRole("button", { name: "頼む" })).toBeDisabled();
  });

  it("次の答えを待つ間は、前の答えのカードから戻せない（答えが入る所なので）", () => {
    setup({ requests: [waiting, answered] });
    expect(
      screen.getByRole("button", { name: "頼む前の文に戻す" }),
    ).toBeDisabled();
  });
});
