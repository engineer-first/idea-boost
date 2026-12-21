import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PhoneOwnNotesStrip } from "./phone-own-notes-strip";

const notes = [
  { id: "a", content: "迷う所を先に見る", color: "yellow" as const },
  { id: "b", content: "はじめの 1 分を短く", color: "yellow" as const },
];

describe("PhoneOwnNotesStrip", () => {
  it("自分の付箋を横に並べ、押すとその付箋を出す", () => {
    const onPublish = vi.fn();
    render(<PhoneOwnNotesStrip notes={notes} onPublish={onPublish} />);
    fireEvent.click(
      screen.getByRole("button", { name: "「はじめの 1 分を短く」を出す" }),
    );
    expect(onPublish).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("上へはらっても出し、はらった後のクリックで二重に出さない", () => {
    const onPublish = vi.fn();
    render(<PhoneOwnNotesStrip notes={notes} onPublish={onPublish} />);
    const note = screen.getByRole("button", {
      name: "「迷う所を先に見る」を出す",
    });
    fireEvent.pointerDown(note, { pointerId: 1, clientX: 50, clientY: 700 });
    fireEvent.pointerUp(note, { pointerId: 1, clientX: 52, clientY: 640 });
    fireEvent.click(note);
    expect(onPublish).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("横へ送る指の動きでは出さない", () => {
    const onPublish = vi.fn();
    render(<PhoneOwnNotesStrip notes={notes} onPublish={onPublish} />);
    const note = screen.getByRole("button", {
      name: "「迷う所を先に見る」を出す",
    });
    fireEvent.pointerDown(note, { pointerId: 1, clientX: 200, clientY: 700 });
    fireEvent.pointerUp(note, { pointerId: 1, clientX: 80, clientY: 690 });
    fireEvent.click(note);
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("出せない間は押せず、付箋が無いときは何も出さない", () => {
    const { rerender } = render(
      <PhoneOwnNotesStrip notes={notes} onPublish={vi.fn()} disabled />,
    );
    for (const button of screen.getAllByRole("button"))
      expect(button).toBeDisabled();
    rerender(<PhoneOwnNotesStrip notes={[]} onPublish={vi.fn()} />);
    expect(screen.queryByTestId("phone-own-notes-strip")).toBeNull();
  });
});
