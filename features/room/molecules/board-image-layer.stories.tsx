import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  SAMPLE_BOARD_CODE_TEXTS,
  SAMPLE_BOARD_IMAGE_SRC,
  SAMPLE_BOARD_IMAGES,
  SAMPLE_HTML_SCREEN,
  SAMPLE_HTML_SCREEN_SRC,
} from "./board-image.fixture";
import { BoardImageLayer } from "./board-image-layer";

const meta = {
  title: "Room/BoardImageLayer",
  component: BoardImageLayer,
  decorators: [
    (Story) => (
      <div
        style={{
          position: "relative",
          width: 920,
          height: 600,
          background: "var(--ib-color-canvas)",
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: {
    images: SAMPLE_BOARD_IMAGES,
    srcOf: (id: string) => SAMPLE_BOARD_IMAGE_SRC[id] ?? "",
    codeTexts: SAMPLE_BOARD_CODE_TEXTS,
    selectedIds: new Set<string>(),
    getZoom: () => 1,
    onSelect: fn(),
    onMove: fn(),
    onDelete: fn(),
    onOpen: fn(),
    onClearSelection: fn(),
  },
} satisfies Meta<typeof BoardImageLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

// 置いた順の「画面 n」だけを出す。名前は出さない。
export const Placed: Story = { name: "置いた画面" };

// 選んだ画面は輪で示す。操作の列は盤面が画面の座標に出す（BoardImageActions）。
export const OneSelected: Story = {
  name: "1 枚を選んだ",
  args: { selectedIds: new Set([SAMPLE_BOARD_IMAGES[0].id]) },
};

// 2 枚を選んだ。
export const ManySelected: Story = {
  name: "2 枚を選んだ",
  args: {
    selectedIds: new Set([
      SAMPLE_BOARD_IMAGES[0].id,
      SAMPLE_BOARD_IMAGES[2].id,
    ]),
  },
};

// Stitch の Code to Clipboard・zip で貼った画面は、HTML をそのまま描く（ADR 0066）。
export const HtmlScreen: Story = {
  name: "画面の HTML",
  args: {
    images: [
      SAMPLE_BOARD_IMAGES[0],
      SAMPLE_BOARD_IMAGES[1],
      SAMPLE_HTML_SCREEN,
    ],
    srcOf: (id: string) =>
      id === SAMPLE_HTML_SCREEN.id
        ? SAMPLE_HTML_SCREEN_SRC
        : (SAMPLE_BOARD_IMAGE_SRC[id] ?? ""),
    htmlWidths: { [SAMPLE_HTML_SCREEN.id]: 390 },
  },
};

// コードの画面を読み込んでいる間。
export const CodeLoading: Story = {
  name: "コードの画面を読み込み中",
  args: { codeTexts: {} },
};

// コードの画面を読めなかったとき。
export const CodeError: Story = {
  name: "コードの画面を読めない",
  args: {
    codeTexts: Object.fromEntries(
      SAMPLE_BOARD_IMAGES.filter((image) => image.kind === "code").map(
        (image) => [image.id, null],
      ),
    ),
  },
};

// つながっていないとき。選べるが、動かす・消すはできない。
export const Disabled: Story = {
  name: "つながっていない",
  args: {
    disabled: true,
    selectedIds: new Set([SAMPLE_BOARD_IMAGES[0].id]),
  },
};

// 投資を締め切った後（ADR 0049）。発表した人が貼った画面に、その案の合計を出す。
export const InvestmentTotals: Story = {
  args: {
    investmentTotals: {
      [SAMPLE_BOARD_IMAGES[0].id]: 18,
      ...(SAMPLE_BOARD_IMAGES[1] ? { [SAMPLE_BOARD_IMAGES[1].id]: 18 } : {}),
    },
  },
};
