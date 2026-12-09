import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  SAMPLE_BOARD_CODE_TEXTS,
  SAMPLE_BOARD_IMAGE_SRC,
  SAMPLE_BOARD_IMAGES,
} from "./board-image.fixture";
import { BoardImageViewer } from "./board-image-viewer";

const [photo, , code] = SAMPLE_BOARD_IMAGES;

const meta = {
  title: "Room/BoardImageViewer",
  component: BoardImageViewer,
  args: { onClose: fn() },
} satisfies Meta<typeof BoardImageViewer>;
export default meta;
type Story = StoryObj<typeof meta>;

// 画像の画面を、自分の画面だけで大きく見る。
export const Image: Story = {
  name: "画像",
  args: { image: photo, src: SAMPLE_BOARD_IMAGE_SRC[photo.id] ?? null },
};

// コードの画面は要約の文を大きく見る。
export const Code: Story = {
  name: "コードの画面",
  args: {
    image: code,
    src: null,
    codeText: SAMPLE_BOARD_CODE_TEXTS[code.id],
  },
};
