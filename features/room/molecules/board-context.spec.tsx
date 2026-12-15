import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildCarryover } from "@/contracts/room-protocol.fixture";
import { mockPhoneWidth } from "../logic/use-wide-board.fixture";
import { BoardContext } from "./board-context";

describe("現在地と補足情報", () => {
  it.each(["issue", "hmw"] as const)(
    "%s の参照付箋は『採用済み』のはんこだけを表示し、決定済みを二重に読み上げない",
    (reference) => {
      render(
        <BoardContext
          phase={buildPhaseStep(1, 3)}
          initialDisclosureId={reference}
          hmwDecidedIssue="決定した課題"
          decidedHmw="決定した問い"
        />,
      );
      const stamp = screen.getByRole("status", { name: "採用済み" });
      expect(stamp).toHaveTextContent("決定");
      expect(
        screen.queryByRole("status", { name: "取り組む課題に決定済み" }),
      ).not.toBeInTheDocument();
      expect(stamp.closest('[data-slot="sticky-note"]')).toHaveAttribute(
        "data-decision-presentation",
        "reference",
      );
    },
  );
  it.each([
    [1, 1, 1],
    [1, 2, 2],
    [1, 3, 3],
    [1, 4, 4],
    [1, 5, 5],
    [2, 1, 6],
    [2, 2, 7],
    [2, 3, 8],
    [2, 4, 9],
    [3, 1, 10],
    [3, 2, 11],
    [3, 3, 12],
    [3, 4, 13],
    [3, 5, 14],
  ] as const)(
    "工程%i-%iを全14工程の%i番目として表示する",
    (phase, step, position) => {
      render(
        <BoardContext
          phase={buildPhaseStep(step, phase)}
          hmwDecidedIssue={null}
          decidedHmw={null}
        />,
      );
      const trigger = screen.getByRole("button", { name: /現在地/ });
      const rail = within(trigger).getByRole("progressbar", {
        name: "全工程の現在地",
      });
      expect(rail).toHaveAttribute("aria-valuemax", "14");
      expect(rail).toHaveAttribute("aria-valuenow", String(position));
      expect(rail.children).toHaveLength(14);
      expect(rail.querySelectorAll('[data-current="true"]')).toHaveLength(1);
      expect(rail.children[position - 1]).toHaveAttribute(
        "data-current",
        "true",
      );
      expect(trigger).not.toHaveTextContent(/\d+\/\d+/);
      fireEvent.click(rail);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("board-current-step")).toHaveAttribute(
        "aria-current",
        "step",
      );
    },
  );

  it.each([1, 2, 3] as const)(
    "フェーズ%iの閉じた表示は作業名と全14工程で、1回開くと3フェーズと正式作業名を確認できる",
    (phase) => {
      render(
        <BoardContext
          phase={buildPhaseStep(2, phase)}
          hmwDecidedIssue={null}
          decidedHmw={null}
        />,
      );
      const trigger = screen.getByRole("button", { name: /現在地/ });
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("progressbar")).toHaveAttribute(
        "aria-valuemax",
        "14",
      );
      expect(
        screen.queryByTestId("board-current-step"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "フィードバック" }),
      ).not.toBeInTheDocument();
      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("board-current-step")).toBeVisible();
      expect(screen.getAllByRole("tab")).toHaveLength(3);
      expect(
        screen.getByRole("list", { name: "このフェーズの全手順" }),
      ).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "全手順を見る" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "概要に戻る" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "閉じる" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/ゴール：/)).not.toBeInTheDocument();
    },
  );

  it("全手順は現在フェーズから開き、閲覧タブを変えても現在地を変えず、再び開くと現在フェーズに戻る", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(2, 2)}
        hmwDecidedIssue={null}
        decidedHmw={null}
      />,
    );
    const trigger = screen.getByRole("button", { name: /現在地/ });
    fireEvent.click(trigger);
    expect(screen.getByRole("tab", { name: /問い/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.getByRole("list", { name: "このフェーズの全手順" }).children,
    ).toHaveLength(4);
    expect(screen.getByText("問い共有").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: /アイデア/ }), {
      button: 0,
    });
    expect(
      screen.getByRole("list", { name: "このフェーズの全手順" }).children,
    ).toHaveLength(5);
    expect(trigger).toHaveTextContent("②問い");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(screen.getByRole("tab", { name: /問い/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("board-current-step")).toHaveTextContent(
      "問い共有",
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("外側の付箋操作も実行し、Escapeでは現在地へフォーカスを戻す", () => {
    const onNote = vi.fn();
    render(
      <>
        <BoardContext
          phase={buildPhaseStep(3, 3)}
          hmwDecidedIssue={null}
          decidedHmw={null}
        />
        <button type="button" onClick={onNote}>
          付箋
        </button>
      </>,
    );
    const trigger = screen.getByRole("button", { name: /現在地/ });
    fireEvent.click(trigger);
    const note = screen.getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(note);
    fireEvent.click(note);
    expect(onNote).toHaveBeenCalledOnce();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    screen.getByRole("tab", { name: /アイデア/ }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("キャンバス内の付箋操作では開いた参照ポップオーバーを閉じない", () => {
    render(
      <>
        <BoardContext
          phase={buildPhaseStep(3, 3)}
          hmwDecidedIssue="決定した課題"
          decidedHmw="決定した問い"
        />
        <div data-testid="board-scroller">
          <button type="button">付箋</button>
        </div>
      </>,
    );
    const issue = screen.getByRole("button", { name: /^決定した課題/ });
    fireEvent.click(issue);
    const note = screen.getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(note);
    fireEvent.click(note);
    expect(issue).toHaveAttribute("aria-expanded", "true");
  });

  it("参照欄の開閉を保持し、ステップ変更時は現在地を畳む", () => {
    const props = {
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "決定済みの課題",
      decidedHmw: null,
    };
    const { rerender } = render(<BoardContext {...props} />);
    const reference = screen.getByRole("button", { name: /^決定した課題/ });
    expect(reference).toHaveAttribute("aria-expanded", "true");
    const trigger = screen.getByRole("button", { name: /現在地/ });
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(reference).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(trigger);
    rerender(<BoardContext {...props} phase={buildPhaseStep(2, 2)} />);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("共有");
    expect(screen.queryByTestId("board-current-step")).not.toBeInTheDocument();
    rerender(<BoardContext {...props} />);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("開始前には点を表示しない", () => {
    render(
      <BoardContext
        phase={{ kind: "lobby" }}
        hmwDecidedIssue={null}
        decidedHmw={null}
      />,
    );
    expect(screen.getByRole("button", { name: /現在地/ })).toHaveTextContent(
      "開始待ち",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("フェーズ3では問いから開き、参照は一度に1項目だけ", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(1, 3)}
        hmwDecidedIssue="解決したい課題"
        decidedHmw="どうすれば解決できるだろうか？"
      />,
    );

    const hmw = screen.getByRole("button", { name: /^決定した問い/ });
    const issue = screen.getByRole("button", { name: /^決定した課題/ });
    expect(hmw).toHaveAttribute("aria-expanded", "true");
    expect(issue).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("どうすれば解決できるだろうか？")).toBeVisible();
    expect(screen.queryByText("解決したい課題")).not.toBeVisible();

    fireEvent.click(hmw);
    expect(hmw).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(hmw);
    expect(hmw).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("どうすれば解決できるだろうか？")).toBeVisible();
    expect(screen.queryByText("解決したい課題")).not.toBeVisible();
    fireEvent.click(issue);
    expect(hmw).toHaveAttribute("aria-expanded", "false");
    expect(issue).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.queryByText("どうすれば解決できるだろうか？"),
    ).not.toBeVisible();
    expect(screen.getByText("解決したい課題")).toBeVisible();
  });

  it.each([2, 3, 4, 5])(
    "3-%iでは問いと課題をマップ用レイアウトにする",
    (step) => {
      render(
        <BoardContext
          initialDisclosureId={null}
          phase={buildPhaseStep(step, 3)}
          hmwDecidedIssue="決定した課題"
          decidedHmw="決定した問い"
        />,
      );

      const references = screen.getByTestId("board-context-references");
      expect(references).toHaveAttribute("data-layout", "map-workspace");
      const question = screen.getByRole("button", { name: /^決定した問い/ });
      const issue = screen.getByRole("button", { name: /^決定した課題/ });
      expect(references).toContainElement(question);
      expect(references).toContainElement(issue);
      expect(question).toHaveAttribute("aria-expanded", "false");
      expect(issue).toHaveAttribute("aria-expanded", "false");

      fireEvent.click(question);
      expect(question).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(issue);
      expect(question).toHaveAttribute("aria-expanded", "false");
      expect(issue).toHaveAttribute("aria-expanded", "true");
    },
  );

  it("3-1では問いと課題を縦積みのレイアウトで表示する", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(1, 3)}
        hmwDecidedIssue="決定した課題"
        decidedHmw="決定した問い"
      />,
    );

    expect(screen.getByTestId("board-context-references")).toHaveAttribute(
      "data-layout",
      "stacked",
    );
  });

  it.each([2, 3, 4, 5])(
    "3-%iの展開した付箋をレイアウト外に表示する",
    (step) => {
      render(
        <BoardContext
          initialDisclosureId={null}
          phase={buildPhaseStep(step, 3)}
          hmwDecidedIssue="決定した課題"
          decidedHmw="決定した問い"
        />,
      );

      const hud = screen.getByTestId("board-context-hud");
      for (const id of ["hmw", "issue"] as const) {
        const trigger = screen.getByRole("button", {
          name: id === "hmw" ? /^決定した問い/ : /^決定した課題/,
        });
        fireEvent.click(trigger);

        const content = screen.getByTestId(`board-reference-${id}-content`);
        const popover = screen.getByTestId(`board-reference-${id}-popover`);
        const note = popover.querySelector<HTMLElement>(
          '[data-slot="sticky-note"]',
        );
        expect(popover).toBeInTheDocument();
        expect(hud).not.toContainElement(popover);
        expect(popover).toContainElement(content);
        expect(note).not.toBeNull();
        expect(note).toHaveStyle({ width: "200px" });
        expect(content).toBeVisible();
        fireEvent.click(trigger);
      }
    },
  );
});

it("全14工程の現在地と次の予告を保ち、閲覧タブでは変えず、成果公開後は予告を消す", () => {
  const props = {
    phase: buildPhaseStep(2, 2),
    hmwDecidedIssue: null,
    decidedHmw: null,
  };
  const view = render(<BoardContext {...props} />);
  const trigger = screen.getByRole("button", { name: /現在地/ });
  expect(trigger).toHaveTextContent("②問い｜共有");
  expect(within(trigger).getByText("次：投票")).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveAttribute(
    "aria-valuemax",
    "14",
  );
  fireEvent.click(trigger);
  fireEvent.mouseDown(screen.getByRole("tab", { name: /アイデア/ }), {
    button: 0,
  });
  expect(trigger).toHaveTextContent("②問い｜共有");
  expect(within(trigger).getByText("次：投票")).toBeVisible();
  view.rerender(<BoardContext {...props} outcomePublished />);
  expect(within(trigger).queryByText(/次：/)).toBeNull();
});

it("手順内をキーボードで読んでいる間の工程変更では常設入口にフォーカスを戻す", () => {
  const props = {
    phase: buildPhaseStep(1, 2),
    hmwDecidedIssue: null,
    decidedHmw: null,
  };
  const { rerender } = render(<BoardContext {...props} />);
  const trigger = screen.getByRole("button", { name: /現在地/ });
  fireEvent.click(trigger);
  screen.getByRole("tab", { name: /問い/ }).focus();
  rerender(<BoardContext {...props} phase={buildPhaseStep(2, 2)} />);
  expect(trigger).toHaveFocus();
});

it("現在より前の手順だけに完了マークを付け、別フェーズを見ても進行を変えない", () => {
  render(
    <BoardContext
      phase={buildPhaseStep(2, 2)}
      hmwDecidedIssue={null}
      decidedHmw={null}
    />,
  );
  const trigger = screen.getByRole("button", { name: /現在地/ });
  fireEvent.click(trigger);
  const steps = () =>
    within(screen.getByRole("list", { name: "このフェーズの全手順" }));
  expect(steps().getAllByRole("img", { name: "完了" })).toHaveLength(1);
  expect(
    steps().getByRole("img", { name: "完了" }).closest("li"),
  ).toHaveTextContent("課題に対する問い（個人）");
  expect(
    within(screen.getByTestId("board-current-step")).queryByRole("img", {
      name: "完了",
    }),
  ).not.toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /課題/ }), { button: 0 });
  expect(steps().getAllByRole("img", { name: "完了" })).toHaveLength(5);
  fireEvent.mouseDown(screen.getByRole("tab", { name: /アイデア/ }), {
    button: 0,
  });
  expect(steps().queryAllByRole("img", { name: "完了" })).toHaveLength(0);
  expect(trigger).toHaveTextContent("②問い｜共有");
});

it("閉じた参照を同一フェーズのステップ・データ更新で開かず、フェーズ入場で初期化する", () => {
  const props = {
    phase: buildPhaseStep(1, 2),
    hmwDecidedIssue: "課題本文",
    decidedHmw: null,
  };
  const { rerender } = render(<BoardContext {...props} />);
  const issue = screen.getByRole("button", { name: /^決定した課題/ });
  expect(issue).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(issue);
  rerender(
    <BoardContext
      {...props}
      phase={buildPhaseStep(2, 2)}
      hmwDecidedIssue="更新本文"
    />,
  );
  expect(issue).toHaveAttribute("aria-expanded", "false");
  rerender(
    <BoardContext
      {...props}
      phase={buildPhaseStep(1, 3)}
      decidedHmw="問い本文"
    />,
  );
  expect(screen.getByRole("button", { name: /^決定した問い/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  expect(issue).toHaveAttribute("aria-expanded", "false");
});

it("採用時の本文・文字サイズと集計票を表示し、参照から編集や投票を提供しない", () => {
  const reference = buildCarryover({
    content: "採用時の本文",
    color: "pink",
    fontSize: 20,
    dotVotes: { subjective: 7, objective: 3 },
  });
  render(
    <BoardContext
      phase={buildPhaseStep(1, 2)}
      hmwDecidedIssue={reference.content}
      decidedHmw={null}
      issueReference={reference}
    />,
  );
  const body = screen.getByRole("region", { name: "決定した課題の本文" });
  expect(body).toHaveTextContent(reference.content);
  expect(body).toHaveStyle({ fontSize: "20px" });
  expect(screen.getByRole("img", { name: /イチオシ！.*7票/ })).toBeVisible();
  expect(screen.getByRole("img", { name: /いいね.*3票/ })).toBeVisible();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getAllByRole("button")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: /^決定した課題/ }));
  expect(body).not.toBeVisible();
  expect(body).toHaveAttribute("tabindex", "-1");
});

it("参照の付箋の票の札も、盤面の付箋と同じ右下の角に貼る", () => {
  const reference = buildCarryover({
    content: "採用時の本文",
    dotVotes: { subjective: 2, objective: 1 },
  });
  render(
    <BoardContext
      phase={buildPhaseStep(1, 2)}
      hmwDecidedIssue={reference.content}
      decidedHmw={null}
      issueReference={reference}
    />,
  );
  const badges = screen
    .getAllByRole("img", { name: /票/ })
    .map((sticker) => sticker.closest("[data-corner]"));
  expect(badges).toHaveLength(2);
  for (const badge of badges) {
    expect(badge).toHaveAttribute("data-corner", "bottom-right");
  }
});

it("「進め方」は現在地カードの中、現在地ボタンの外に並べ、カードの高さを増やさない", () => {
  render(
    <BoardContext
      phase={buildPhaseStep(3, 2)}
      hmwDecidedIssue="決定した課題"
      decidedHmw={null}
      guideControl={<button type="button">進め方</button>}
    />,
  );
  const card = screen.getByRole("group", { name: "現在地" });
  const guide = screen.getByRole("button", { name: "進め方" });
  expect(card).toContainElement(guide);
  expect(
    screen.getByRole("button", { name: /^現在地：/ }),
  ).not.toContainElement(guide);
});

it("全体の流れを開いている間は「進め方」を出さず、Tabで手順へ進める", () => {
  render(
    <BoardContext
      phase={buildPhaseStep(3, 2)}
      hmwDecidedIssue="決定した課題"
      decidedHmw={null}
      guideControl={<button type="button">進め方</button>}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /^現在地：/ }));
  expect(
    screen.queryByRole("button", { name: "進め方" }),
  ).not.toBeInTheDocument();
});

describe("2軸マップのステップへ入るときの参照カード", () => {
  it("3-1で問いのカードを開いたまま3-2へ進むと、カードを閉じて入りマップの左上を隠さない", () => {
    const props = {
      hmwDecidedIssue: "決定した課題",
      decidedHmw: "決定した問い",
    };
    const { rerender } = render(
      <BoardContext phase={buildPhaseStep(1, 3)} {...props} />,
    );
    expect(
      screen.getByRole("button", { name: /^決定した問い/ }),
    ).toHaveAttribute("aria-expanded", "true");

    rerender(<BoardContext phase={buildPhaseStep(2, 3)} {...props} />);

    expect(
      screen.getByRole("button", { name: /^決定した問い/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("2-1で閉じた課題のカードは、2-2へ進んでも閉じたままにする", () => {
    const props = {
      hmwDecidedIssue: "決定した課題",
      decidedHmw: null,
    };
    const { rerender } = render(
      <BoardContext phase={buildPhaseStep(1, 2)} {...props} />,
    );
    const issue = screen.getByRole("button", { name: /^決定した課題/ });
    expect(issue).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(issue);

    rerender(<BoardContext phase={buildPhaseStep(2, 2)} {...props} />);

    expect(
      screen.getByRole("button", { name: /^決定した課題/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });
});

describe("作業中のテーマ表示", () => {
  it("メニューを開かなくても現在のテーマを常に表示する", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(1, 1)}
        hmwDecidedIssue={null}
        decidedHmw={null}
        roomName="文化祭の来場者が迷うこと"
      />,
    );
    const theme = screen.getByTestId("board-room-theme");
    expect(theme).toHaveTextContent("テーマ：文化祭の来場者が迷うこと");
    expect(theme).toHaveAttribute("title", "文化祭の来場者が迷うこと");
  });
  it("テーマが未入力なら「テーマ未設定」も枠も出さない", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(2, 1)}
        hmwDecidedIssue={null}
        decidedHmw={null}
        roomName={null}
      />,
    );
    expect(screen.queryByTestId("board-room-theme")).not.toBeInTheDocument();
    expect(screen.queryByText("テーマ未設定")).not.toBeInTheDocument();
  });
  it("ルームの状態が届く前は「テーマ未設定」と仮表示せず、枠だけ残す", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(1, 1)}
        hmwDecidedIssue={null}
        decidedHmw={null}
        roomName={null}
        roomNameLoading
      />,
    );
    const theme = screen.getByTestId("board-room-theme");
    expect(theme).not.toHaveTextContent("テーマ未設定");
    expect(theme).toHaveAttribute("aria-busy", "true");
  });
  it("テーマを渡さない画面では表示しない", () => {
    render(
      <BoardContext
        phase={buildPhaseStep(1, 1)}
        hmwDecidedIssue={null}
        decidedHmw={null}
      />,
    );
    expect(screen.queryByTestId("board-room-theme")).not.toBeInTheDocument();
  });
});

describe("スマホ縦の決定事項（札から下のシートで開く）", () => {
  it.each([
    [2, 2, "決定した課題"],
    [3, 3, "決定した問い"],
  ] as const)(
    "%i-%i では決定事項を札だけにし、押すと下のシートで全文を読める",
    (phaseNumber, step, label) => {
      mockPhoneWidth();
      render(
        <BoardContext
          phase={buildPhaseStep(step, phaseNumber)}
          hmwDecidedIssue="決定した課題の本文"
          decidedHmw={phaseNumber === 3 ? "決定した問いの本文" : null}
        />,
      );
      // 札だけを出し、盤面の上に本文のカードを広げない。
      expect(screen.queryByText(`${label}の本文`)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: label }));
      const sheet = screen.getByRole("dialog", { name: label });
      expect(within(sheet).getByText(`${label}の本文`)).toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole("button", { name: "閉じる" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it("札は開いたシートだけを開いた状態として読み上げ、シートの本文にキーボードで入れる", () => {
    mockPhoneWidth();
    render(
      <BoardContext
        phase={buildPhaseStep(3, 3)}
        hmwDecidedIssue="決定した課題の本文"
        decidedHmw="決定した問いの本文"
      />,
    );
    const hmw = screen.getByRole("button", { name: /^決定した問い/ });
    const issue = screen.getByRole("button", { name: /^決定した課題/ });
    expect(hmw).toHaveAttribute("aria-expanded", "false");
    expect(issue).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(hmw);
    expect(hmw).toHaveAttribute("aria-expanded", "true");
    expect(issue).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("board-reference-hmw-content")).toHaveAttribute(
      "tabindex",
      "0",
    );
  });

  it("2-2 では開く前の札を開いた状態として読み上げない", () => {
    mockPhoneWidth();
    render(
      <BoardContext
        phase={buildPhaseStep(2, 2)}
        hmwDecidedIssue="決定した課題の本文"
        decidedHmw={null}
      />,
    );
    expect(
      screen.getByRole("button", { name: /^決定した課題/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("ステップが変わると開いていたシートを閉じる", () => {
    mockPhoneWidth();
    const { rerender } = render(
      <BoardContext
        phase={buildPhaseStep(2, 2)}
        hmwDecidedIssue="決定した課題の本文"
        decidedHmw={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^決定した課題/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    rerender(
      <BoardContext
        phase={buildPhaseStep(1, 3)}
        hmwDecidedIssue="決定した課題の本文"
        decidedHmw="決定した問いの本文"
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
