import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SaveRoomFlowField } from "./save-room-flow-field";

// 作成のフォームの中に置くので、Enter や「残す」でルームを作らない。
function renderInForm(
  onSave = vi.fn().mockResolvedValue({ ok: true }),
  setupKey = "a",
) {
  const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
  render(
    <form
      onSubmit={(event) => onSubmit(event.nativeEvent as SubmitEvent)}
      data-testid="create"
    >
      <input name="name" defaultValue="テーマ" />
      <SaveRoomFlowField onSave={onSave} setupKey={setupKey} />
      <button type="submit">作る</button>
    </form>,
  );
  return { onSave, onSubmit };
}

const field = () =>
  screen.getByRole("textbox", { name: "この流れに名前をつけて残す" });

describe("流れに名前をつけて残す", () => {
  it("名前を入れて「残す」を押すと残し、残したことを知らせる。ルームは作らない", async () => {
    const user = userEvent.setup();
    const { onSave, onSubmit } = renderInForm();
    await user.type(field(), "定例の30分");
    await user.click(screen.getByRole("button", { name: "残す" }));
    expect(onSave).toHaveBeenCalledWith("定例の30分");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "「定例の30分」を残しました",
    );
    expect(field()).toHaveValue("");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("名前の欄で Enter を押しても、ルームは作らずに残す", async () => {
    const user = userEvent.setup();
    const { onSave, onSubmit } = renderInForm();
    await user.type(field(), "定例{Enter}");
    expect(onSave).toHaveBeenCalledWith("定例");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("名前が空のうちは押せない。作成のテーマの名前とは別に送る", async () => {
    renderInForm();
    expect(screen.getByRole("button", { name: "残す" })).toBeDisabled();
    expect(field()).not.toHaveAttribute("name");
  });

  it("残せなかった理由を欄の下に出し、入れた名前は残す", async () => {
    const user = userEvent.setup();
    renderInForm(
      vi.fn().mockResolvedValue({
        ok: false,
        error: "残せる流れは10件までです。",
      }),
    );
    await user.type(field(), "定例");
    await user.click(screen.getByRole("button", { name: "残す" }));
    expect(await screen.findByText("残せる流れは10件までです。")).toBeVisible();
    expect(field()).toHaveValue("定例");
    expect(field()).toHaveAccessibleDescription("残せる流れは10件までです。");
  });

  it("通信そのものに失敗しても、残せなかったことを伝える", async () => {
    const user = userEvent.setup();
    renderInForm(vi.fn().mockRejectedValue(new Error("offline")));
    await user.type(field(), "定例");
    await user.click(screen.getByRole("button", { name: "残す" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "残せませんでした",
    );
    expect(screen.getByRole("button", { name: "残す" })).toBeEnabled();
  });

  it("残したあとに流れを変えたら、「残しました」を消す", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    const view = render(<SaveRoomFlowField onSave={onSave} setupKey="a" />);
    await user.type(field(), "定例{Enter}");
    expect(await screen.findByRole("status")).toHaveTextContent("残しました");
    view.rerender(<SaveRoomFlowField onSave={onSave} setupKey="b" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
