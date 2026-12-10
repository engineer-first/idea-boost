import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FreePresentationState } from "@/contracts/free-presentation";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { FreePresentationStatus } from "./free-presentation-status";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
const NAMES = ["はな", "たろう", "じろう", "さぶ"];
const COLORS = ["blue", "yellow", "green", "pink"] as const;
const members: ProtocolMember[] = [A, B, C, D].map((userId, i) => ({
  userId,
  name: NAMES[i],
  color: COLORS[i],
}));
const presentation: FreePresentationState = {
  id: "55555555-5555-4555-8555-555555555555",
  revision: "66666666-6666-4666-8666-666666666666",
  status: "active",
  order: [A, B, C, D].map((userId, i) => ({ userId, name: NAMES[i] })),
  currentIndex: 1,
  results: ["done"],
};

const meta = {
  title: "Room/FreePresentationStatus",
  component: FreePresentationStatus,
  args: {
    presentation,
    currentUserId: A,
    members,
    connectedUserIds: [A, B, C, D],
    disabled: false,
    onAdvance: fn(),
    onMove: fn(),
    onStop: fn(),
  },
  decorators: [
    (Story) => (
      // 欄はヘッダー右上のボタンから下へ開くので、下と左に場所を空けて右に寄せる。
      <TooltipProvider>
        <div className="flex min-h-[28rem] justify-end p-4">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof FreePresentationStatus>;
export default meta;
type Story = StoryObj<typeof meta>;

// 聞いている人。誰の発表中で何人目かが、閉じたままでも分かる。
export const Listening: Story = {};

// 順番を開いた所。まだの人は行を持って並べ替えられる。
export const ListeningOpen: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByTestId("free-presentation-trigger"),
    );
    await expect(
      within(document.body).getByRole("dialog", { name: "発表の順番" }),
    ).toBeVisible();
  },
};

// 発表している本人。終えるのは本人で、横の「次の人へ」で渡す。
export const Presenting: Story = {
  args: { currentUserId: B },
};

// 最後の人。「発表を終える」で発表が終わる。
export const PresentingLast: Story = {
  args: {
    currentUserId: D,
    presentation: {
      ...presentation,
      currentIndex: 3,
      results: ["done", "passed", "done"],
    },
  },
};

// 発表している人が抜けた。順番では「抜けた」と出て、パスは確かめずに送る。
export const PresenterLeft: Story = {
  args: {
    members: members.filter((member) => member.userId !== B),
    connectedUserIds: [A, C, D],
  },
  play: ListeningOpen.play,
};

// 全員が終えた。閉じるまで結果が残る。
export const FinishedOpen: Story = {
  args: {
    presentation: {
      ...presentation,
      status: "finished",
      currentIndex: null,
      results: ["done", "passed", "done", "done"],
    },
  },
  play: ListeningOpen.play,
};

// スマホ縦の幅。「次の人へ」は絵だけにしてヘッダーに収める。
export const PhonePresenting: Story = {
  args: Presenting.args,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// まだの人の行を持ち上げた所。行に影が付き、入る所に線が出る（つまみは出さない）。
export const DraggingRow: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByTestId("free-presentation-trigger"),
    );
    const dialog = within(document.body).getByRole("dialog", {
      name: "発表の順番",
    });
    const rows = within(dialog).getAllByRole("listitem");
    const row = rows[3];
    const box = row.getBoundingClientRect();
    const y = box.top + box.height / 2;
    fireEvent.pointerDown(row, { pointerId: 1, button: 0, clientY: y });
    fireEvent.pointerMove(row, { pointerId: 1, clientY: y - box.height });
    await expect(
      within(document.body).getByTestId("free-presentation-insert-line"),
    ).toBeVisible();
  },
};

// つながっていない間。並べ替えと「次の人へ」は押せない。
export const Disconnected: Story = {
  args: { currentUserId: B, disabled: true },
  play: ListeningOpen.play,
};

// 発表ごとに投資する（ADR 0049）の途中。行には自分が入れた額だけが出る。
export const InvestingOpen: Story = {
  args: {
    presentation: {
      ...presentation,
      currentIndex: 2,
      results: ["done", "done"],
      invest: { budget: 20, openIndex: 1, closed: false },
    },
    investment: {
      mine: [{ turnIndex: 1, amount: 7 }],
      totals: null,
      onClose: fn(),
    },
  },
  play: ListeningOpen.play,
};

// 全員が終えた。最後の案は「投資を締め切る」まで開いている。
export const InvestFinishedOpen: Story = {
  args: {
    presentation: {
      ...presentation,
      status: "finished",
      currentIndex: null,
      results: ["done", "passed", "done", "done"],
      invest: { budget: 20, openIndex: 3, closed: false },
    },
    investment: {
      mine: [
        { turnIndex: 2, amount: 5 },
        { turnIndex: 3, amount: 10 },
      ],
      totals: null,
      onClose: fn(),
    },
  },
  play: ListeningOpen.play,
};

// 締め切った後。案ごとの合計を全員に出す（誰がいくら入れたかは出さない）。
export const InvestClosedOpen: Story = {
  args: {
    presentation: {
      ...presentation,
      status: "finished",
      currentIndex: null,
      results: ["done", "passed", "done", "done"],
      invest: { budget: 20, openIndex: null, closed: true },
    },
    investment: {
      mine: [],
      totals: [
        {
          turnIndex: 0,
          presenterUserId: A,
          name: NAMES[0],
          amount: 18,
          imageIds: [],
        },
        {
          turnIndex: 2,
          presenterUserId: C,
          name: NAMES[2],
          amount: 7,
          imageIds: [],
        },
        {
          turnIndex: 3,
          presenterUserId: D,
          name: NAMES[3],
          amount: 25,
          imageIds: [],
        },
      ],
      onClose: fn(),
    },
  },
  play: ListeningOpen.play,
};
