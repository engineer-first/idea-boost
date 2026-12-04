import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSharedOutcome } from "@/contracts/shared-outcomes.fixture";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { SharedOutcomeBoard } from "./shared-outcome-board";

describe("成果の2軸盤面", () => {
  it("採用結果と公開された票数を表示し、未確定の票数は表示しない", () => {
    const snapshot = buildSharedOutcome().snapshot;
    if (!snapshot) throw new Error("snapshot required");
    snapshot.notes[0].votes = { subjective: 2, objective: 3 };
    const { rerender } = render(
      <SharedOutcomeBoard label="課題" phase={1} snapshot={snapshot} />,
    );
    const list = within(screen.getByRole("list"));
    expect(list.getByText("採用済み")).toBeInTheDocument();
    // 課題フェーズでは「需要ありそう」の枠を「いいね」と呼ぶ。
    expect(
      list.getByText("イチオシ！ 2票 / いいね 3票 / 合計 5票"),
    ).toBeInTheDocument();
    snapshot.notes[0].votes = null;
    snapshot.decisions = [];
    rerender(<SharedOutcomeBoard label="課題" phase={1} snapshot={snapshot} />);
    expect(list.queryByText("採用済み")).not.toBeInTheDocument();
    expect(list.queryByText(/合計.*票/)).not.toBeInTheDocument();
  });
  it.each([1, 2, 3, 4, 5])(
    "3-%sの記録でも保存済みアイデアを2軸上の中心座標で再現する",
    (step) => {
      const snapshot = buildSharedOutcome().snapshot;
      if (!snapshot) throw new Error("snapshot required");
      snapshot.phase = { kind: "step", phase: 3, step };
      snapshot.notes = [
        { ...snapshot.notes[0], id: "map-note", phase: 3, x: 50, y: 50 },
      ];
      snapshot.groups = [];
      render(
        <SharedOutcomeBoard label="アイデア" phase={3} snapshot={snapshot} />,
      );
      expect(screen.getByText(/縦軸：価値/)).toBeInTheDocument();
      const note = screen.getByRole("img").querySelector("rect");
      expect(note).toHaveAttribute("x", "700");
      expect(note).toHaveAttribute("y", "375");
      expect(
        within(screen.getByRole("list")).queryByText(
          "実現のしやすさ 50 / 価値 50",
        ),
      ).not.toBeInTheDocument();
    },
  );
});

it("保存した色と重なり順を盤面に再現する", () => {
  const snapshot = buildSharedOutcome().snapshot;
  if (!snapshot) throw new Error("snapshot required");
  snapshot.notes = [
    { ...snapshot.notes[0], id: "front", color: "blue", stackOrder: 2 },
    { ...snapshot.notes[0], id: "back", color: "pink", stackOrder: 1 },
  ];
  snapshot.groups = [];
  render(<SharedOutcomeBoard label="課題" phase={1} snapshot={snapshot} />);
  const rectangles = screen.getByRole("img").querySelectorAll("rect");
  expect(rectangles[0]).toHaveAttribute(
    "fill",
    NOTE_COLOR_STYLES.pink.backgroundColor,
  );
  expect(rectangles[1]).toHaveAttribute(
    "fill",
    NOTE_COLOR_STYLES.blue.backgroundColor,
  );
});

it.each([1, 2, 3])(
  "Owner向けフェーズ%sの成果も内部座標を省き、本文・分類・状態・票数を示す",
  (phase) => {
    const snapshot = buildSharedOutcome().snapshot;
    if (!snapshot) throw new Error("snapshot required");
    const note = { ...snapshot.notes[0], phase };
    note.x = 1145.80481372;
    note.y = -16.08523418;
    note.votes = { subjective: 2, objective: 3 };
    snapshot.notes = [note];
    snapshot.groups = [
      {
        id: "meaningful-group",
        name: "つながりのきっかけ",
        noteIds: [note.id],
      },
    ];
    snapshot.decisions = [
      {
        phase,
        noteId: note.id,
        content: note.content,
        votes: { subjective: 2, objective: 3 },
      },
    ];
    render(
      <SharedOutcomeBoard label="成果" phase={phase} snapshot={snapshot} />,
    );
    const list = within(screen.getByRole("list"));
    expect(list.getByText(note.content)).toBeVisible();
    expect(list.getByText("採用済み")).toBeVisible();
    expect(list.getByText("グループ：つながりのきっかけ")).toBeVisible();
    const objective = phase === 3 ? "需要ありそう" : "いいね";
    expect(
      list.getByText(`イチオシ！ 2票 / ${objective} 3票 / 合計 5票`),
    ).toBeVisible();
    expect(
      list.queryByText(/配置 \(|実現のしやすさ .*\/ 価値/),
    ).not.toBeInTheDocument();
  },
);
