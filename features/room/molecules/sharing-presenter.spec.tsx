import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildSharingState } from "@/contracts/room-protocol.fixture";
import { NOTE_COLOR_NAMES } from "@/features/room-members";
import { SharingPresenter } from "./sharing-presenter";

describe("SharingPresenter", () => {
  it.each([
    { startsAt: 2_000, expected: "まもなく発表" },
    { startsAt: null, expected: "発表中" },
  ])(
    "開始予告と発表中は発表者名と全体の順番だけを示す ($startsAt)",
    ({ startsAt, expected }) => {
      const sharing = buildSharingState({
        status: "active",
        currentIndex: 1,
        results: ["done"],
        startsAt,
      });
      render(
        <TooltipProvider>
          <SharingPresenter sharing={sharing} />
        </TooltipProvider>,
      );
      // 音声操作で、見えている文字を言って押せるようにする（WCAG 2.5.3）。
      const trigger = screen.getByRole("button");
      expect(trigger).not.toHaveAttribute("aria-label");
      expect(trigger).toHaveAccessibleName(
        new RegExp(
          `^${expected}\\s*${sharing.order[1].name}\\s*：発表者と全体の順番を確認$`,
        ),
      );
      expect(screen.getByTestId("sharing-order")).toBeInTheDocument();
      expect(screen.getAllByTestId("avatar")).toHaveLength(3);
      expect(screen.getAllByTestId("member-voting-complete")).toHaveLength(1);
      expect(screen.getByText(expected)).toBeVisible();
      expect(screen.getByText(sharing.order[1].name)).toBeVisible();
    },
  );

  it.each([
    { status: "ready" as const, expected: "一人ずつ共有します" },
    { status: "complete" as const, expected: "共有完了" },
  ])(
    "発表者がいない間は、ボタンの名前で共有の様子を伝える ($status)",
    ({ status, expected }) => {
      render(
        <TooltipProvider>
          <SharingPresenter
            sharing={buildSharingState({ status, currentIndex: null })}
          />
        </TooltipProvider>,
      );
      expect(screen.getByRole("button")).toHaveAccessibleName(
        `${expected}：発表者と全体の順番を確認`,
      );
    },
  );
});

it("共有順に含まれない途中参加者も選べ、退出者は選べない", () => {
  const sharing = buildSharingState();
  const current = sharing.order[0];
  const late = {
    userId: "44444444-4444-4444-8444-444444444444",
    name: "途中参加",
    color: "blue" as const,
  };
  const onSelectMember = vi.fn();
  render(
    <TooltipProvider>
      <SharingPresenter
        sharing={sharing}
        onSelectMember={onSelectMember}
        currentUserId={current.userId}
        members={[current, late]}
      />
    </TooltipProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
  );
  expect(
    screen.queryByRole("button", {
      name: `${sharing.order[1].name}：ルームから外す`,
    }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "途中参加：ルームから外す" }),
  );
  expect(onSelectMember).toHaveBeenCalledExactlyOnceWith(late.userId);
});

it("共有中も在籍者の切断を示し、共有順だけに残る退出者とは区別する", () => {
  const sharing = buildSharingState();
  render(
    <TooltipProvider>
      <SharingPresenter
        sharing={sharing}
        members={sharing.order.slice(0, 2)}
        connectedUserIds={[sharing.order[0].userId]}
      />
    </TooltipProvider>,
  );
  expect(screen.getAllByTestId("member-disconnected")).toHaveLength(1);
  fireEvent.click(
    screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
  );
  expect(screen.getAllByTestId("member-disconnected")).toHaveLength(2);
  expect(screen.getByText("退出済み")).toBeVisible();
});

describe("今の発表者のパス", () => {
  const active = buildSharingState({
    status: "active",
    currentIndex: 1,
    results: ["done"],
  });
  const [me, presenter, next] = active.order;
  function renderPresenter(
    props: Partial<Parameters<typeof SharingPresenter>[0]> = {},
  ) {
    const onPassPresenter = vi.fn();
    const onSelectMember = vi.fn();
    const view = render(
      <TooltipProvider>
        <SharingPresenter
          sharing={active}
          currentUserId={me.userId}
          members={active.order}
          connectedUserIds={[me.userId, next.userId]}
          onPassPresenter={onPassPresenter}
          onSelectMember={onSelectMember}
          {...props}
        />
      </TooltipProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
    );
    return { ...view, onPassPresenter, onSelectMember };
  }

  it("発表中の行にだけパスを出し、切断中の発表者は確認なしでパスする", () => {
    const { onPassPresenter } = renderPresenter();
    const passButtons = screen.getAllByRole("button", { name: /をパスする$/ });
    expect(passButtons).toHaveLength(1);
    expect(passButtons[0]).toHaveAccessibleName(`${presenter.name}をパスする`);
    fireEvent.click(passButtons[0]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onPassPresenter).toHaveBeenCalledOnce();
  });

  it("接続中の発表者は確認してからパスし、キャンセルでは送らない", () => {
    const { onPassPresenter } = renderPresenter({
      connectedUserIds: active.order.map((member) => member.userId),
    });
    fireEvent.click(
      screen.getByRole("button", { name: `${presenter.name}をパスする` }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      `${presenter.name}さんの番をパスしますか？`,
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onPassPresenter).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: `${presenter.name}をパスする` }),
    );
    fireEvent.click(screen.getByRole("button", { name: "パスする" }));
    expect(onPassPresenter).toHaveBeenCalledOnce();
  });

  it("発表中の行そのものを押すとルームから外す確認へ進む", () => {
    const { onSelectMember, onPassPresenter } = renderPresenter();
    fireEvent.click(
      screen.getByRole("button", { name: `${presenter.name}：ルームから外す` }),
    );
    expect(onSelectMember).toHaveBeenCalledExactlyOnceWith(presenter.userId);
    expect(onPassPresenter).not.toHaveBeenCalled();
  });

  it("自分が発表者のときはパスを出さない", () => {
    renderPresenter({ currentUserId: presenter.userId });
    expect(
      screen.queryByRole("button", { name: /をパスする$/ }),
    ).not.toBeInTheDocument();
  });

  it("交代の準備中や操作できない間はパスを押せない", () => {
    renderPresenter({ passDisabled: true });
    expect(
      screen.getByRole("button", { name: `${presenter.name}をパスする` }),
    ).toBeDisabled();
  });

  it("確認中に発表者が交代したら確認を閉じる", () => {
    const connectedUserIds = active.order.map((member) => member.userId);
    const { rerender, onPassPresenter } = renderPresenter({ connectedUserIds });
    fireEvent.click(
      screen.getByRole("button", { name: `${presenter.name}をパスする` }),
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    rerender(
      <TooltipProvider>
        <SharingPresenter
          sharing={{
            ...active,
            revision: "44444444-4444-4444-8444-444444444444",
            currentIndex: 2,
            results: ["done", "done"],
          }}
          currentUserId={me.userId}
          members={active.order}
          connectedUserIds={connectedUserIds}
          onPassPresenter={onPassPresenter}
        />
      </TooltipProvider>,
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onPassPresenter).not.toHaveBeenCalled();
  });
});

it("共有する順番の各行に、その人の付箋の色見本を色の名前つきで出す", () => {
  const sharing = buildSharingState();
  const late = {
    userId: "44444444-4444-4444-8444-444444444444",
    name: "途中参加",
    color: "orange" as const,
  };
  render(
    <TooltipProvider>
      <SharingPresenter
        sharing={sharing}
        currentUserId={sharing.order[0].userId}
        members={[...sharing.order, late]}
        onSelectMember={vi.fn()}
      />
    </TooltipProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
  );
  const self = sharing.order[0];
  expect(
    screen.getByText(`付箋の色：${NOTE_COLOR_NAMES[self.color]}`),
  ).toBeInTheDocument();
  const other = sharing.order[1];
  expect(
    screen.getByRole("button", { name: `${other.name}：ルームから外す` }),
  ).toHaveAccessibleDescription(
    `付箋の色：${NOTE_COLOR_NAMES[other.color]} これから`,
  );
  expect(
    screen.getByRole("button", { name: "途中参加：ルームから外す" }),
  ).toHaveAccessibleDescription("付箋の色：薄い水色");
});
