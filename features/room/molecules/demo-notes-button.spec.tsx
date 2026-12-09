import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DemoNotesButton } from "./demo-notes-button";

describe("デモの付箋のボタン", () => {
  it("開いてセットを選ぶと、そのセットを入れる", async () => {
    const onAdd = vi.fn();
    render(<DemoNotesButton added={[]} disabled={false} onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "デモの付箋" }));
    expect(
      await screen.findByRole("button", { name: /授業のふりかえり.*37 枚/ }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /学生ハッカソン/ }));
    expect(onAdd).toHaveBeenCalledWith("hackathon");
  });

  it("入れ終わったセットは選べない", async () => {
    render(
      <DemoNotesButton
        added={["hackathon"]}
        disabled={false}
        onAdd={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "デモの付箋" }));
    expect(
      await screen.findByRole("button", { name: /学生ハッカソン.*入れました/ }),
    ).toBeDisabled();
  });
});
