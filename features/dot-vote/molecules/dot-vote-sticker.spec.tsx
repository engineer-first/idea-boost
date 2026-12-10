import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DotVoteSticker } from "./dot-vote-sticker";

describe("DotVoteSticker", () => {
  it("自分の「需要ありそう」シールは票数を示し、1票取り消せる", () => {
    const onRemove = vi.fn();
    render(
      <DotVoteSticker
        phase={3}
        kind="objective"
        count={2}
        state="confirmed"
        onRemove={onRemove}
      />,
    );

    const sticker = screen.getByRole("button", {
      name: "「需要ありそう」シール 2票のうち1票を取り消す",
    });
    const image = within(sticker).getByTestId(
      "dot-vote-sticker-image-objective",
    );

    expect(image).toHaveClass("size-7", "rounded-md", "border-2");
    expect(
      within(image).getByTestId("dot-vote-sticker-icon-objective"),
    ).toBeInTheDocument();

    fireEvent.click(sticker);

    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it.each([
    { kind: "subjective", label: "イチオシ！", tooltip: "イチオシ！（主観）" },
    {
      kind: "objective",
      label: "需要ありそう",
      tooltip: "需要ありそう（客観）",
    },
  ] as const)(
    "付箋に貼った「$label」シールにフォーカスすると「$tooltip」をツールチップで示し、基準の一文は出さない",
    async ({ kind, label, tooltip }) => {
      render(
        <DotVoteSticker
          phase={3}
          kind={kind}
          count={1}
          state="confirmed"
          onRemove={vi.fn()}
        />,
      );

      const sticker = screen.getByRole("button", {
        name: `「${label}」シールを取り消す`,
      });
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      act(() => sticker.focus());

      const shown = await screen.findByRole("tooltip");
      expect(shown).toHaveTextContent(tooltip);
      expect(shown.textContent).not.toMatch(
        /激しく共感する|自分以外の人にも価値がありそう/,
      );
    },
  );

  it.each([
    [1, "「いいね」シールを取り消す"],
    [3, "「いいね」シール 3票のうち1票を取り消す"],
  ])(
    "%i票のシールの取り消しは「%s」と読み上げ、票数を重ねない",
    (count, name) => {
      render(
        <DotVoteSticker
          phase={1}
          kind="objective"
          count={count}
          state="confirmed"
          onRemove={vi.fn()}
        />,
      );

      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    },
  );

  it("プレビューは操作対象にせず、票を貼る位置として示す", () => {
    render(
      <DotVoteSticker phase={3} kind="subjective" count={1} state="preview" />,
    );

    expect(
      screen.getByLabelText("「イチオシ！」シールを貼る位置"),
    ).toHaveAttribute("data-state", "preview");
  });

  it.each([1, 12])(
    "投票結果では集計した%d票を同数のシールと独立した票数で表示する",
    (count) => {
      render(
        <DotVoteSticker
          phase={3}
          kind="subjective"
          count={count}
          state="result"
        />,
      );

      const result = screen.getByRole("img", {
        name: `「イチオシ！」シール ${count}票`,
      });
      expect(
        within(result).queryAllByTestId("dot-vote-sticker-image-subjective"),
      ).toHaveLength(count);
      expect(
        within(result).getByTestId("dot-vote-result-count-subjective"),
      ).toHaveTextContent(String(count));
      expect(screen.queryByText(`×${count}`)).not.toBeInTheDocument();
    },
  );

  it("投票結果のうち AI の票は、白抜きの AI の印で人の票と分け、読み上げにも数を添える", () => {
    render(
      <DotVoteSticker
        phase={1}
        kind="objective"
        count={3}
        aiCount={2}
        state="result"
      />,
    );

    const result = screen.getByRole("img", {
      name: "「いいね」シール 3票（うち AI 2票）",
    });
    const stickers = within(result).getAllByTestId(
      "dot-vote-sticker-image-objective",
    );
    expect(stickers.map((sticker) => sticker.dataset.ai === "true")).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("投票結果が0票ならシールも票数も表示しない", () => {
    render(
      <DotVoteSticker phase={3} kind="subjective" count={0} state="result" />,
    );

    expect(
      screen.queryByRole("img", { name: "「イチオシ！」シール 0票" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("dot-vote-result-count-subjective"),
    ).not.toBeInTheDocument();
  });

  it("結果シールは22pxを維持し、票数との間を15px空ける", () => {
    render(
      <DotVoteSticker phase={3} kind="objective" count={2} state="result" />,
    );

    const result = screen.getByRole("img", {
      name: "「需要ありそう」シール 2票",
    });
    for (const sticker of within(result).getAllByTestId(
      "dot-vote-sticker-image-objective",
    )) {
      expect(sticker).toHaveClass("size-[22px]");
    }
    expect(
      within(result).getByTestId("dot-vote-result-count-objective"),
    ).toHaveClass("ml-[15px]");
  });

  it("投票中の個別シールには×1を表示しない", () => {
    render(
      <DotVoteSticker
        phase={3}
        kind="subjective"
        count={1}
        state="confirmed"
      />,
    );

    expect(screen.queryByText("×1")).not.toBeInTheDocument();
  });

  it("投票中のシールはポインター操作の開始を親へ通知する", () => {
    const onDragStart = vi.fn();
    render(
      <DotVoteSticker
        phase={3}
        kind="objective"
        count={1}
        state="confirmed"
        onRemove={vi.fn()}
        onDragStart={onDragStart}
      />,
    );

    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "「需要ありそう」シールを取り消す",
      }),
      { pointerId: 7, clientX: 20, clientY: 30 },
    );

    expect(onDragStart).toHaveBeenCalledWith(
      expect.objectContaining({ pointerId: 7 }),
    );
  });

  it("シールをドラッグした後のクリックでは既存の取り消しを二重発火しない", () => {
    const onRemove = vi.fn();
    render(
      <DotVoteSticker
        phase={3}
        kind="objective"
        count={1}
        state="confirmed"
        onRemove={onRemove}
        onDragStart={vi.fn()}
      />,
    );

    const sticker = screen.getByRole("button", {
      name: "「需要ありそう」シールを取り消す",
    });
    fireEvent.pointerDown(sticker, {
      pointerId: 8,
      clientX: 20,
      clientY: 30,
    });
    fireEvent.pointerMove(sticker, {
      pointerId: 8,
      clientX: 60,
      clientY: 70,
    });
    fireEvent.click(sticker);

    expect(onRemove).not.toHaveBeenCalled();
  });
});
