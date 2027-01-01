// スタート画面のプレゼンテーション層の単体テスト。

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildLobbyPhase } from "@/contracts/phase.fixture";
import { buildMembers } from "@/contracts/room-protocol.fixture";
import { buildRoomNameControls } from "../logic/room-name.fixture";
import { useMemberRemoval } from "../logic/use-member-removal";
import { RoomLobbyView } from "./room-lobby-view";

const ME = "11111111-1111-4111-8111-111111111111";
const buildAiSeats = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    seatId: `33333333-3333-4333-8333-33333333333${index}`,
  }));

function renderView(
  overrides: Partial<React.ComponentProps<typeof RoomLobbyView>> = {},
) {
  return render(
    <RoomLobbyView
      members={buildMembers(3, ME)}
      currentUserId={ME}
      phase={buildLobbyPhase()}
      inviteCode="AB12CD"
      inviteUrl="https://idea-flow.example/invite/AB12CD"
      connectionStatus="open"
      isStarting={false}
      onStart={vi.fn()}
      onLeave={vi.fn()}
      isLeaving={false}
      {...overrides}
    />,
  );
}

describe("RoomLobbyView", () => {
  it("開始ボタンは「▶ スタート」と示す", () => {
    renderView();
    const start = screen.getByTestId("start-phase-button");
    expect(start).toHaveAccessibleName("スタート");
    expect(start.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("非ホストのときも開始ボタンが表示される", () => {
    renderView({});
    expect(screen.getByTestId("start-phase-button")).toBeInTheDocument();
  });

  it("「開始する」クリックで onStart が呼ばれる", async () => {
    const onStart = vi.fn();
    const user = userEvent.setup();
    renderView({ onStart });
    await user.click(screen.getByTestId("start-phase-button"));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("isStarting=true のときボタンが disabled になり文言が「開始中…」になる", () => {
    renderView({ isStarting: true });
    const button = screen.getByTestId("start-phase-button");
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("開始中…");
  });

  it("接続が切れているときはボタンが disabled になる", () => {
    renderView({ connectionStatus: "closed" });
    expect(screen.getByTestId("start-phase-button")).toBeDisabled();
  });

  it("退出処理中にはスタートできない", () => {
    renderView({ isLeaving: true });
    expect(screen.getByTestId("start-phase-button")).toBeDisabled();
  });

  it.each([
    ["connecting", "接続中"],
    ["reconnecting", "再接続中"],
    ["closed", "再接続中"],
    ["auth-required", "接続が切れました"],
    ["unavailable", "このルームは利用できません"],
  ] as const)(
    "%s になるとすぐに接続の状態を出す",
    (connectionStatus, message) => {
      renderView({ connectionStatus });
      expect(screen.getByTestId("lobby-connection-status")).toHaveTextContent(
        message,
      );
    },
  );

  it("open では接続の状態を出さない", () => {
    renderView({ connectionStatus: "open" });
    expect(
      screen.queryByTestId("lobby-connection-status"),
    ).not.toBeInTheDocument();
  });

  it("メンバー数を見出しに出す", () => {
    renderView({ members: buildMembers(4, ME) });
    expect(
      screen.getByTestId("room-lobby-view-member-count"),
    ).toHaveTextContent("4人");
  });

  it("見出しは語の途中で折り返さず、読点の後だけで改行できる", () => {
    renderView();
    const heading = screen.getByRole("heading", {
      name: "準備ができたら、はじめよう。",
    });
    // 句ごとに折り返さない単位にまとめ、句の間だけに改行位置を置く。
    const phrases = Array.from(
      heading.querySelectorAll<HTMLElement>("span.inline-block"),
    ).map((phrase) => phrase.textContent);
    expect(phrases).toEqual(["準備ができたら、", "はじめよう。"]);
    expect(heading.querySelectorAll("wbr")).toHaveLength(1);
    // ブラウザは inline-block の句の間に空白を挟んで名前を作るため、名前は一続きで指定する。
    expect(heading).toHaveAttribute(
      "aria-label",
      "準備ができたら、はじめよう。",
    );
  });

  it("1 人でも始められるよう、自分の AI を入れる空き席を出し、押すと AI をつなぐ画面を開く", () => {
    const onInviteAi = vi.fn();
    renderView({ members: buildMembers(1, ME), onInviteAi });
    const members = screen.getByRole("group", { name: "参加者" });
    fireEvent.click(
      within(members).getByRole("button", { name: "自分の AI を入れる" }),
    );
    expect(onInviteAi).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("メンバーの参加を待っています。")).toBeNull();
  });

  it("AI をつなげない画面では、空き席を出さない", () => {
    renderView({ members: buildMembers(1, ME) });
    expect(
      screen.queryByRole("button", { name: "自分の AI を入れる" }),
    ).toBeNull();
  });

  it("入った AI の席を、参加メンバーの並びに AI として出す", () => {
    renderView({ members: buildMembers(1, ME), aiSeats: buildAiSeats(2) });
    const members = screen.getByRole("group", { name: "参加者" });
    expect(within(members).getAllByTestId("lobby-ai-seat")).toHaveLength(2);
    expect(within(members).getAllByText(/^AI \d$/)).toHaveLength(2);
  });

  it.each([
    [4, 0, 0, false],
    [3, 0, 0, true],
    [2, 2, 2, false],
    [1, 2, 2, true],
    [20, 3, 0, false],
  ])(
    "人が %i 人・AI の席が %i 席なら、AI の席を %i 席並べ、空き席は %s（人の顔を小さくしないよう 4 席まで）",
    (people, seats, shownSeats, invite) => {
      renderView({
        members: buildMembers(people, ME),
        aiSeats: buildAiSeats(seats),
        onInviteAi: vi.fn(),
      });
      expect(screen.queryAllByTestId("lobby-ai-seat")).toHaveLength(shownSeats);
      expect(
        screen.queryAllByRole("button", { name: "自分の AI を入れる" }),
      ).toHaveLength(invite ? 1 : 0);
    },
  );

  it("名乗るときだけ、キャラが名前を言う", () => {
    const { unmount } = renderView({ introduceCharacter: true });
    expect(
      screen
        .getAllByRole("status")
        .some(
          (status) =>
            status.textContent === "ぼくはひらめ。進め方を案内するね。",
        ),
    ).toBe(true);
    unmount();
    renderView();
    expect(screen.queryByText(/ひらめ/)).toBeNull();
  });

  it("進み方と全体の流れのパネルは中に押せる部品が無いので、パネル自体を Tab で選んでスクロールできる", () => {
    renderView();
    // Chromium はスクロール領域を自動で選べるが、Safari では tabindex が無いと届かない。
    expect(
      screen.getByRole("region", { name: "進み方と全体の流れ" }),
    ).toHaveAttribute("tabindex", "0");
  });

  it("次のステップへの進み方と、3フェーズ全ステップの名前・目安時間を開始前に見せる", () => {
    renderView();
    const guide = screen.getByRole("region", { name: "進み方と全体の流れ" });
    expect(guide).toHaveTextContent(
      "やることをやったら「次のステップへ」を押して次へ",
    );
    expect(guide).toHaveTextContent("約80分");
    const flow = within(guide).getByRole("list", { name: "全体の流れ" });
    const phases = within(flow).getAllByRole("listitem", {
      name: /^[①②③]/,
    });
    expect(phases).toHaveLength(3);
    const steps = phases.flatMap((phase) =>
      within(phase).getAllByRole("listitem"),
    );
    expect(steps).toHaveLength(14);
    expect(steps[0]).toHaveTextContent("1-1");
    expect(steps[0]).toHaveTextContent("自分の課題（個人）");
    expect(steps[0]).toHaveTextContent("3分");
    expect(steps[13]).toHaveTextContent("3-5");
    expect(steps[13]).toHaveTextContent("アイデアを決定");
    expect(steps[13]).toHaveTextContent("10分");
  });

  // 進み方は 1 行だけ一番上に置き、すぐ下に今日の流れを見せる。設定はその下に置く。
  it("左のパネルは進み方の 1 行と全体の流れから始まり、部品・種類・見本の順に続く", () => {
    renderView({
      skippedSteps: {
        skippedSteps: [],
        disabled: false,
        toggle: vi.fn(),
        replace: vi.fn(),
      },
      boardMode: { boardMode: "flow", disabled: false, change: vi.fn() },
      startPhase: { startPhase: 1, disabled: false, change: vi.fn() },
      recipeConsult: {
        state: { remaining: 2, consultations: [] },
        pending: false,
        failed: false,
        disabled: false,
        consult: vi.fn(),
        apply: vi.fn(),
        applyDisabled: false,
        currentRecipeId: null,
      },
    });
    const guide = within(
      screen.getByRole("region", { name: "進み方と全体の流れ" }),
    );
    const order = [
      guide.getByRole("heading", { name: "進み方" }),
      guide.getByRole("heading", { name: "全体の流れ" }),
      guide.getByRole("list", { name: "全体の流れ" }),
      guide.getByRole("group", { name: "持って足す" }),
      guide.getByRole("group", { name: "進め方" }),
      guide.getByText("見本"),
      guide.getByRole("heading", { name: "AI に相談" }),
    ];
    for (const [index, element] of order.slice(1).entries())
      expect(
        order[index].compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
  });

  it("data-phase と data-host を container がテストから参照できる形で持つ", () => {
    renderView({ phase: buildLobbyPhase() });
    const view = screen.getByTestId("room-lobby-view");
    expect(view).toHaveAttribute("data-phase", "lobby");
    expect(view).not.toHaveAttribute("data-host");
  });
});

describe("退出ボタン", () => {
  it("ホストは「退出する」ボタンが描画される", () => {
    renderView({});
    expect(
      screen.getByRole("button", { name: "退出する" }),
    ).toBeInTheDocument();
  });

  it("非ホストは「退出する」ボタンが描画される", () => {
    renderView({});
    expect(
      screen.getByRole("button", { name: "退出する" }),
    ).toBeInTheDocument();
  });

  it("ホストの「退出する」で確認 Dialog が開き、確定で onLeave が呼ばれる", async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    renderView({ onLeave });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("退出しますか？")).toBeInTheDocument();
    await user.click(screen.getByTestId("leave-confirm-action"));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("「キャンセル」で Dialog が閉じて onLeave は呼ばれない", async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    renderView({ onLeave });
    await user.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onLeave).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId("leave-button")).toHaveFocus(),
    );
  });

  it("isLeaving=true のときホストボタンは disabled で文言が「退出中…」", () => {
    renderView({ isLeaving: true });
    const button = screen.getByRole("button", { name: /退出/ });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("退出中…");
  });
});

describe("招待リンク/コード", () => {
  it("招待コードと「リンクをコピー」を出し、URLの全文は出さない", () => {
    renderView({
      inviteCode: "ZZ99XX",
      inviteUrl: "https://example/invite/ZZ99XX",
    });
    const invite = screen.getByTestId("room-lobby-view-invite");
    expect(
      within(invite).getByRole("button", { name: "招待リンクをコピー" }),
    ).toHaveTextContent("リンクをコピー");
    expect(
      within(invite).getByRole("button", { name: / 招待コードをコピー$/ }),
    ).toHaveTextContent("ZZ99XX");
    expect(invite).not.toHaveTextContent("https://example/invite/ZZ99XX");
    expect(invite.innerHTML).not.toContain("https://example/invite/ZZ99XX");
  });

  it("「リンクをコピー」1つで、テーマ・参加リンク・招待コードを含む招待文をコピーする", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    try {
      renderView({ roomName: buildRoomNameControls({ name: "J05" }) });
      const invite = screen.getByTestId("room-lobby-view-invite");
      expect(
        within(invite).queryByRole("button", { name: "招待文をコピー" }),
      ).not.toBeInTheDocument();
      await act(async () =>
        fireEvent.click(
          within(invite).getByRole("button", { name: "招待リンクをコピー" }),
        ),
      );
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        [
          "Idea Boost のルームに招待します。",
          "テーマ: J05",
          "参加リンク: https://idea-flow.example/invite/AB12CD",
          "招待コード: AB12CD",
        ].join("\n"),
      );
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("招待欄に補助の説明文を出さない", () => {
    renderView();
    expect(screen.getByTestId("room-lobby-view-invite")).not.toHaveTextContent(
      "リンクやコードを送って",
    );
  });
});

it("招待URLの共有は明示操作からURLだけを送る", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: share,
  });
  try {
    renderView();
    expect(share).not.toHaveBeenCalled();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "招待リンクを共有" }));
    expect(share).toHaveBeenCalledExactlyOnceWith({
      url: "https://idea-flow.example/invite/AB12CD",
    });
  } finally {
    Reflect.deleteProperty(navigator, "share");
  }
});

const NO_AI_SEATS = buildAiSeats(0);
function MemberRemovalPreview({
  members,
  aiSeats = NO_AI_SEATS,
}: {
  members: ReturnType<typeof buildMembers>;
  aiSeats?: ReturnType<typeof buildAiSeats>;
}) {
  const memberRemoval = useMemberRemoval({
    currentUserId: ME,
    members,
    aiSeats,
    connected: true,
    blocked: false,
    send: () => true,
  });
  return (
    <RoomLobbyView
      members={members}
      aiSeats={aiSeats}
      currentUserId={ME}
      phase={buildLobbyPhase()}
      inviteCode="AB12CD"
      inviteUrl="https://example.test"
      connectionStatus="open"
      isStarting={false}
      onStart={vi.fn()}
      onLeave={vi.fn()}
      isLeaving={false}
      memberRemoval={memberRemoval}
    />
  );
}

it("20人全員を表示し、参加者の除外を取消すと選んだ参加者へ戻る", async () => {
  const members = buildMembers(20, ME);
  const user = userEvent.setup();
  render(<MemberRemovalPreview members={members} />);
  for (const member of members)
    expect(screen.getByText(member.name)).toBeVisible();
  const target = screen.getByRole("button", {
    name: `${members[19].name}：ルームから外す`,
  });
  await user.click(target);
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "キャンセル" }));
  await vi.waitFor(() => expect(target).toHaveFocus());
});

it("開始待ちの AI の席も、人と同じ確認から外す。2 つあるときは選んだ方を確認に出す", async () => {
  const user = userEvent.setup();
  render(
    <MemberRemovalPreview
      members={buildMembers(1, ME)}
      aiSeats={buildAiSeats(2)}
    />,
  );
  await user.click(
    screen.getByRole("button", { name: "AI 2：ルームから外す" }),
  );
  const dialog = screen.getByRole("alertdialog", {
    name: "この参加者をルームから外しますか？",
  });
  expect(within(dialog).getByText("AI 2")).toBeVisible();
  expect(
    within(dialog).getByRole("button", { name: "ルームから外す" }),
  ).toBeEnabled();
});

it("参加者がロビーで成果を選ばず退出を確認できる", async () => {
  const user = userEvent.setup();
  const onLeave = vi.fn();
  renderView({ onLeave });

  await user.click(screen.getByRole("button", { name: "退出する" }));
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "退出する",
    }),
  );
  expect(onLeave).toHaveBeenCalledExactlyOnceWith();
});

it("待機画面でホスト=%sも現在名を確認して変更を開ける", () => {
  const request = vi.fn();
  renderView({ roomName: buildRoomNameControls({ request }) });
  expect(screen.getByText("J05")).toBeInTheDocument();
  const edit = screen.getByRole("button", { name: "J05" });
  expect(edit).toHaveAccessibleDescription("テーマを変更");
  fireEvent.click(edit);
  expect(request).toHaveBeenCalledOnce();
});

it("テーマ名をボタンにしても、見出しとボタンはテーマ名で読まれる", () => {
  renderView({ roomName: buildRoomNameControls() });
  expect(
    screen.getByRole("heading", { level: 1, name: "J05" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "J05" }),
  ).toHaveAccessibleDescription("テーマを変更");
});

it("待機画面でテーマ名のテキストをクリックしても変更を開ける", () => {
  const request = vi.fn();
  renderView({
    roomName: buildRoomNameControls({ name: "課題のテーマ", request }),
  });
  fireEvent.click(screen.getByText("課題のテーマ"));
  expect(request).toHaveBeenCalledOnce();
});

it("テーマ変更が無効または送信中のときはテキストをクリックしても変更を開かない", () => {
  const request = vi.fn();
  renderView({
    roomName: buildRoomNameControls({
      name: "課題のテーマ",
      disabled: true,
      request,
    }),
  });
  fireEvent.click(screen.getByText("課題のテーマ"));
  expect(request).not.toHaveBeenCalled();
});

describe("待機中のアイコン変更", () => {
  it("自分の顔だけを変更操作にし、名前の編集とは別に操作できる", async () => {
    const cycle = vi.fn();
    const request = vi.fn();
    const member = buildMembers(3, ME)[0];
    renderView({
      avatarChange: {
        cycle,
        pending: false,
        disabled: false,
        error: null,
      },
      displayName: {
        draft: member.name,
        onDraftChange: vi.fn(),
        open: false,
        pending: false,
        disabled: false,
        error: null,
        request,
        onOpenChange: vi.fn(),
        onConfirm: vi.fn(),
      },
    });
    const user = userEvent.setup();
    const face = screen.getByRole("button", { name: "自分のアイコンを変更" });
    expect(face).toContainElement(
      screen.getByRole("img", { name: member.name }),
    );
    await user.hover(face);
    expect(cycle).not.toHaveBeenCalled();
    await user.click(face);
    expect(cycle).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
    const name = screen.getByRole("button", {
      name: `${member.name}：表示名を変更`,
    });
    expect(name.querySelector('[data-testid="avatar"]')).toBeNull();
    name.focus();
    await user.keyboard("{Enter}");
    expect(request).toHaveBeenCalledOnce();
    expect(
      screen.getAllByRole("button", { name: "自分のアイコンを変更" }),
    ).toHaveLength(1);
  });
  it("変更操作だけで次のアイコンを要求し、保存・取消は求めない", async () => {
    const cycle = vi.fn();
    renderView({
      avatarChange: {
        cycle,
        pending: false,
        disabled: false,
        error: null,
      },
    });
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "自分のアイコンを変更" }));
    expect(cycle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("変更中は文言を出さず、自分のアイコンにスピナーを重ねる", () => {
    renderView({
      avatarChange: {
        cycle: vi.fn(),
        pending: true,
        disabled: false,
        error: null,
      },
    });
    const face = screen.getByTestId("lobby-avatar-change");
    expect(face).toHaveAttribute("aria-busy", "true");
    expect(face.querySelector('[data-slot="spinner"]')).not.toBeNull();
    expect(screen.queryByText("アイコンを変更中…")).not.toBeInTheDocument();
  });
  it("接続が切れていても、アイコンを変更できない理由の説明文は出さない", () => {
    renderView({
      connectionStatus: "closed",
      avatarChange: {
        cycle: vi.fn(),
        pending: false,
        disabled: true,
        error: null,
      },
    });
    expect(
      screen.getByRole("button", { name: "自分のアイコンを変更" }),
    ).toBeDisabled();
    expect(screen.queryByText(/再接続すると/)).not.toBeInTheDocument();
  });
  it("操作できない接続ではボタンを無効にし、候補なしの説明は出さない", () => {
    renderView({
      avatarChange: {
        cycle: vi.fn(),
        pending: false,
        disabled: true,
        error: null,
      },
    });
    expect(
      screen.getByRole("button", { name: "自分のアイコンを変更" }),
    ).toBeDisabled();
    expect(
      screen.queryByText(/未使用のアイコンがない/),
    ).not.toBeInTheDocument();
  });

  it("AI の相談を使い切り返事も無いときは、相談の欄の場所ごと出さず、見本のチップは残す", () => {
    const { container } = renderView({
      recipeConsult: {
        state: { remaining: 0, consultations: [] },
        pending: false,
        failed: false,
        disabled: true,
        consult: vi.fn(),
        apply: vi.fn(),
        applyDisabled: false,
        currentRecipeId: null,
      },
    });
    expect(screen.getByText("見本")).toBeInTheDocument();
    expect(screen.queryByText("AI に相談")).not.toBeInTheDocument();
    expect(container.querySelector('[class*="consult"]')).toBeNull();
  });
});
