import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";
import { ShareCardDialog } from "./share-card-dialog";

const meta = {
  title: "Room/ShareCardDialog",
  component: ShareCardDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    outcome: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      hmw: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
    },
  },
} satisfies Meta<typeof ShareCardDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 開いた直後。ルームの中身を何も載せない。 */
export const Default: Story = {};

async function check(canvasElement: HTMLElement, names: string[]) {
  const screen = within(canvasElement.ownerDocument.body);
  for (const name of names) {
    await userEvent.click(await screen.findByRole("checkbox", { name }));
  }
}

export const WithIdea: Story = {
  play: ({ canvasElement }) => check(canvasElement, ["採用したアイデア"]),
};

export const WithAllItems: Story = {
  play: ({ canvasElement }) =>
    check(canvasElement, ["採用したアイデア", "決定した問い", "決定した課題"]),
};

export const LongContent: Story = {
  args: {
    outcome: {
      issue: "初めて参加する学生が意見を出しづらい。".repeat(20),
      hmw: "どうすれば全員が安心してアイデアを共有できるだろうか？".repeat(20),
      idea: "最初の一分は匿名でアイデアを書く。気になる案から話し始める。".repeat(
        30,
      ),
    },
  },
  play: ({ canvasElement }) =>
    check(canvasElement, ["採用したアイデア", "決定した問い", "決定した課題"]),
};

/** 画像を共有できる端末（主にスマホ）。「共有する」が主ボタンになる。 */
export const ShareCapableDevice: Story = {
  beforeEach: () => {
    const original = {
      share: Object.getOwnPropertyDescriptor(navigator, "share"),
      canShare: Object.getOwnPropertyDescriptor(navigator, "canShare"),
    };
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: fn(async () => undefined),
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
    return () => {
      for (const [key, descriptor] of Object.entries(original)) {
        if (descriptor) Object.defineProperty(navigator, key, descriptor);
        else Reflect.deleteProperty(navigator, key);
      }
    };
  },
};

/** 投稿文をコピーできなかったとき。 */
export const CopyFailed: Story = {
  beforeEach: () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => Promise.reject(new Error("denied")) },
    });
    return () => {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    };
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await screen.findByRole("button", { name: "投稿文をコピー" }),
    );
  },
};
