import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import { fn } from "storybook/test";
import appEn from "@/messages/en/app.json";
import { AskChips } from "./ask-chips";
import { BoardAskBubble } from "./board-ask-bubble";

const meta = {
  title: "Room/BoardAskBubble",
  component: BoardAskBubble,
  args: {
    from: "#2・夜も使いたい の先に書く",
    count: 2,
    mode: { kind: "compose" },
    onPlace: fn(async () => true),
    placing: false,
    error: null,
    chips: (
      <AskChips
        chips={[
          { key: "graph:2", label: "#2" },
          { key: "note:n1", label: "夜も使いたい" },
        ]}
        onRemove={fn()}
      />
    ),
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6">
        <div className="max-w-160">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof BoardAskBubble>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 書いて送ると AI に頼むカードになる。自分で書くだけなら「メモで置く」。 */
export const Compose: Story = { name: "書く" };

/** 一度送った直後。置いたカードを自分の Claude で実行する入口が増えても、送るボタンは枠の中に残る。 */
export const Placed: Story = {
  name: "送った直後",
  args: { placedRunUrl: "#" },
};

/** 自分の AI が待ち受けているとき、選んだ回答待ちのカードをその場で頼む。 */
export const AskListening: Story = {
  name: "待ち受けている AI に頼む",
  args: { mode: { kind: "ask", onAsk: fn() } },
};

export const Asked: Story = {
  name: "自分の AI が答えている",
  args: { mode: { kind: "asked" } },
};

export const PlacedEnglish: Story = {
  name: "送った直後（英語）",
  args: { placedRunUrl: "#" },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={{ app: appEn }}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
};

/** 選んだのが自分の回答待ちのカードなら、自分の Claude で実行する入口を出す。 */
export const Run: Story = {
  name: "回答待ちのカード",
  args: { count: 1, chips: undefined, mode: { kind: "run", url: "#" } },
};

/** ログインしていない人には、送る前から回答にログインが要ることを知らせる。 */
export const Guest: Story = {
  name: "ログインしていない人",
  args: { onGuestSignIn: fn() },
};

export const PlaceError: Story = {
  name: "置けなかった",
  args: { error: "カードを置けませんでした。もう一度置いてください。" },
};
