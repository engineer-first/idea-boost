import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef } from "react";
import { fn, userEvent, within } from "storybook/test";
import { emptyAiConnectionsFixture } from "@/contracts/ai-connections.fixture";
import { AiConnectButton, AiConnectProvider } from "@/features/ai-connect";
import {
  FeedbackPanel,
  FeedbackPrompt,
  useFeedback,
} from "@/features/feedback";
import { OutcomeCanvasEntry } from "./outcome-canvas-entry";
import { RoomOutcomeView } from "./room-outcome-view";

const meta = {
  title: "Room/RoomOutcomeView",
  component: RoomOutcomeView,
  parameters: { layout: "fullscreen" },
  args: {
    connected: true,
    outcome: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      hmw: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
    },
    onBackToBoard: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RoomOutcomeView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Complete: Story = {};
/** 1 人（+ 自分の AI）で決めた成果。見出しで「チーム」と言わない（ADR 0037 の 1 人の例外）。 */
export const Solo: Story = {
  args: {
    outcome: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      hmw: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
      solo: true,
    },
  },
};
/** 上から ① アイデア → ② モックアップ → ③ AI と PRD → ④ 文書。次の一歩と AI の道具は文書の下に折りたたむ。 */
export const FourSections: Story = {
  args: {
    mockup: (
      <section aria-label="モックアップを作る" style={{ marginTop: "2rem" }}>
        <h2 className="text-lg font-bold">モックアップを作る</h2>
        <p>画面のたたき台を作って、ここへ戻します。</p>
      </section>
    ),
    canvas: <OutcomeCanvasEntry href="/completed-rooms/room/graph" />,
    prd: (
      <section
        aria-label="PRD の下書き"
        style={{ marginTop: "2rem", minHeight: "40rem" }}
      >
        <h2 className="text-lg font-bold">PRD の下書き</h2>
        <p>課題・使う人・作るもの…</p>
      </section>
    ),
    followThrough: (
      <section aria-label="次の一歩" style={{ marginTop: "1rem" }}>
        <h2 className="text-lg font-bold">次の一歩</h2>
        <p>決めたことを、来週の行動にします。</p>
      </section>
    ),
    reflection: (
      <section aria-label="採用案を次に進める" style={{ marginTop: "2rem" }}>
        <h2 className="text-lg font-bold">利用者の困りごとを確かめる</h2>
      </section>
    ),
  },
};
/** 道しるべの「文書」を押した後。道しるべの下で止まり、着いた段を淡い青で示し、道しるべの丸を青にする。 */
export const ArrivedAtDocument: Story = {
  args: { ...FourSections.args },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "文書" }),
    );
  },
};
export const LongContent: Story = {
  args: {
    outcome: {
      issue:
        "初めて参加する学生が意見を出しづらい。\n" +
        "発言の機会が限られ、自分の考えが十分に伝わらない。".repeat(40),
      hmw:
        "どうすれば全員が安心してアイデアを共有できるだろうか？\n" +
        "初めて参加した人の目線で考える。".repeat(40),
      idea: `${"最初の一分は匿名でアイデアを書く。気になる案から話し始める。\n".repeat(100).slice(0, 1996)}末尾確認`,
    },
  },
};
/** 課題のステップを飛ばした流れ（カスタムの流れ）。決めた問いとアイデアだけを並べる。 */
export const WithoutIssue: Story = {
  args: {
    outcome: {
      issue: null,
      hmw: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
    },
  },
};
/** フリーボードから決めた部屋。課題・問いは無いので、決めたアイデアだけを出す。 */
export const IdeaOnly: Story = {
  args: {
    outcome: {
      issue: null,
      hmw: null,
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
    },
  },
};
export const Disconnected: Story = { args: { connected: false } };
export const MissingDecision: Story = { args: { outcome: null } };
export const Revisit: Story = {
  args: { authorized: true, connected: false, onBackToBoard: undefined },
};

export const AccessUnavailable: Story = {
  args: { authorized: false, connected: false, onBackToBoard: undefined },
};

async function attemptCopy(
  canvasElement: HTMLElement,
  writeText: (text: string) => Promise<void>,
): Promise<void> {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  try {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "成果をコピー" }),
    );
  } finally {
    if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
}

export const CopyPending: Story = {
  play: async ({ canvasElement }) => {
    await attemptCopy(canvasElement, () => new Promise<void>(() => {}));
  },
};

export const CopyRejected: Story = {
  play: async ({ canvasElement }) => {
    await attemptCopy(canvasElement, async () => {
      throw new Error("Clipboard permission denied");
    });
  },
};

export const SaveFailed: Story = {
  play: async ({ canvasElement }) => {
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => {
      throw new Error("Download unavailable");
    };
    try {
      await userEvent.click(
        within(canvasElement).getByRole("button", { name: "テキストを保存" }),
      );
    } finally {
      URL.createObjectURL = createObjectURL;
    }
  },
};

export const WithFeedback: Story = {
  render: function Render(args) {
    const feedbackButtonRef = useRef<HTMLButtonElement>(null);
    const feedback = useFeedback("outcome-story", async (_room, input) => ({
      ok: true,
      id: input.id,
    }));
    return (
      <>
        <RoomOutcomeView
          {...args}
          onOpenFeedback={() => feedback.open("app")}
          feedbackButtonRef={feedbackButtonRef}
          onExportSuccess={feedback.schedulePrompt}
          onExportFailure={feedback.cancelPrompt}
          feedbackPrompt={
            <FeedbackPrompt
              feedback={feedback}
              returnFocusRef={feedbackButtonRef}
            />
          }
        />
        <FeedbackPanel feedback={feedback} />
      </>
    );
  },
};

/** 盤面から来た成果画面。見出しの右に「自分の AI をつなぐ」を置く。 */
export const WithAiConnect: Story = {
  args: { headerAction: <AiConnectButton from="outcome" /> },
  decorators: [
    (Story) => (
      <AiConnectProvider
        fetchConnections={async () => emptyAiConnectionsFixture()}
      >
        <Story />
      </AiConnectProvider>
    ),
  ],
};
