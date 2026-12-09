import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  SAMPLE_BOARD_CODE_TEXTS,
  SAMPLE_BOARD_IMAGE_SRC,
  SAMPLE_BOARD_IMAGES,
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
    canArrange: false,
    getZoom: () => 1,
    onSelect: fn(),
    onMove: fn(),
    onDelete: fn(),
    onArrange: fn(),
    onOpen: fn(),
    onClearSelection: fn(),
  },
} satisfies Meta<typeof BoardImageLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

// 置いた順の「画面 n」だけを出す。名前は出さない。
export const Placed: Story = { name: "置いた画面" };

// 1 枚を選ぶと、大きく見る・消すが出る。
export const OneSelected: Story = {
  name: "1 枚を選んだ",
  args: { selectedIds: new Set([SAMPLE_BOARD_IMAGES[0].id]) },
};

// 2 枚以上を選ぶと、横に並べるが出る。
export const ManySelected: Story = {
  name: "2 枚を選んだ",
  args: {
    selectedIds: new Set([
      SAMPLE_BOARD_IMAGES[0].id,
      SAMPLE_BOARD_IMAGES[2].id,
    ]),
    canArrange: true,
  },
};

// コードの画面を読み込んでいる間。
export const CodeLoading: Story = {
  name: "コードの画面を読み込み中",
  args: { codeTexts: {} },
};
