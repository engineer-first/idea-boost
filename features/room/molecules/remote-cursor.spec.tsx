import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { RemoteCursor } from "./remote-cursor";

describe("RemoteCursor", () => {
  it("ドラッグ中は通常の名前だけを表示し、idle でも薄くしない", () => {
    const cursor = {
      userId: "22222222-2222-4222-8222-222222222222",
      name: "Taro",
      color: "green" as const,
      x: 100,
      y: 200,
      draggingNoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      lastSeenAt: 1_000,
    };
    render(<RemoteCursor cursor={cursor} isIdle />);

    expect(screen.getByText(cursor.name)).toBeVisible();
    expect(screen.queryByText("付箋を移動中")).not.toBeInTheDocument();
    expect(
      screen.getByTestId(`remote-cursor-${cursor.userId}`),
    ).not.toHaveClass("opacity-40");
  });

  it("名前・色・操作対象を色だけに依存せず表示し、操作を妨げない", () => {
    render(
      <RemoteCursor
        cursor={{
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Very Long Participant Name That Must Be Truncated",
          color: "green",
          x: 100,
          y: 200,
          draggingNoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          lastSeenAt: 1_000,
        }}
        isIdle
      />,
    );

    const cursor = screen.getByTestId(
      "remote-cursor-22222222-2222-4222-8222-222222222222",
    );
    expect(cursor).toHaveClass("pointer-events-none", "size-0");
    expect(cursor).not.toHaveClass("opacity-40");
    expect(cursor).toHaveAttribute(
      "data-dragging-note-id",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    // 付箋を掴んでいる間は、止まっていても誰が持っているかを示し続ける。
    expect(screen.getByText(/Very Long Participant Name/)).toBeVisible();
    expect(screen.queryByText("付箋を移動中")).not.toBeInTheDocument();
  });

  it("止まったカーソルは名前の札を見えなくし、矢印は残す", () => {
    render(
      <RemoteCursor
        cursor={{
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Hanako",
          color: "green",
          x: 10,
          y: 20,
          draggingNoteId: null,
          lastSeenAt: 1_000,
        }}
        isIdle
      />,
    );

    expect(screen.getByText("Hanako")).not.toBeVisible();
    expect(
      screen
        .getByTestId("remote-cursor-22222222-2222-4222-8222-222222222222")
        .querySelector("svg"),
    ).toBeVisible();
  });

  it("止まっていたカーソルがまた動くと、名前の札を見える状態に戻す", () => {
    const cursor = {
      userId: "22222222-2222-4222-8222-222222222222",
      name: "Hanako",
      color: "green" as const,
      x: 10,
      y: 20,
      draggingNoteId: null,
      lastSeenAt: 1_000,
    };
    const { rerender } = render(<RemoteCursor cursor={cursor} isIdle />);
    expect(screen.getByText("Hanako")).not.toBeVisible();

    rerender(
      <RemoteCursor
        cursor={{ ...cursor, x: 30, lastSeenAt: 9_000 }}
        isIdle={false}
      />,
    );

    expect(screen.getByText("Hanako")).toBeVisible();
  });

  it("停止中は矢印だけを薄くし、操作対象を表示しない", () => {
    render(
      <RemoteCursor
        cursor={{
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Hanako",
          color: "green",
          x: 10,
          y: 20,
          draggingNoteId: null,
          lastSeenAt: 1_000,
        }}
        isIdle
      />,
    );

    const cursor = screen.getByTestId(
      "remote-cursor-22222222-2222-4222-8222-222222222222",
    );
    expect(cursor).toHaveAttribute("data-idle", "true");
    expect(cursor).not.toHaveClass("opacity-40");
    expect(cursor.querySelector("svg")).toHaveClass("opacity-40");
    expect(cursor).not.toHaveAttribute("data-dragging-note-id");
    expect(screen.queryByText("付箋を移動中")).not.toBeInTheDocument();
  });

  it("カーソルと名前ラベルにメンバーの付箋色を適用する", () => {
    render(
      <RemoteCursor
        cursor={{
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 100,
          y: 200,
          draggingNoteId: null,
          lastSeenAt: 1_000,
        }}
        isIdle={false}
      />,
    );

    const expectedColor = NOTE_COLOR_STYLES.green.backgroundColor;
    const cursor = screen.getByTestId(
      "remote-cursor-22222222-2222-4222-8222-222222222222",
    );

    expect(cursor.querySelector("svg")).toHaveClass("text-foreground");
    expect(cursor.querySelector("svg")).toHaveStyle({
      fill: expectedColor,
    });
    expect(screen.getByText("Taro").parentElement).toHaveClass(
      "border-foreground/15",
    );
    expect(screen.getByText("Taro").parentElement).toHaveStyle({
      backgroundColor: expectedColor,
      color: NOTE_COLOR_STYLES.green.foregroundColor,
    });
  });
});
