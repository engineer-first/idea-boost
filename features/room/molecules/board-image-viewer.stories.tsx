import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  SAMPLE_BOARD_CODE_TEXTS,
  SAMPLE_BOARD_IMAGE_SRC,
  SAMPLE_BOARD_IMAGES,
  SAMPLE_HTML_SCREEN,
  SAMPLE_HTML_SCREEN_SRC,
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

// 画像の画面を、押した人だけが大きく見る。
export const Image: Story = {
  name: "画像",
  args: { image: photo, src: SAMPLE_BOARD_IMAGE_SRC[photo.id] ?? null },
};

// 画面の HTML（Stitch の Code to Clipboard・zip）は、そのまま描き、中をスクロールできる。
export const Html: Story = {
  name: "画面の HTML",
  args: {
    image: SAMPLE_HTML_SCREEN,
    src: SAMPLE_HTML_SCREEN_SRC,
    htmlWidth: 390,
  },
};

// 前の版で貼った、要約の文だけのコードの画面。
export const Code: Story = {
  name: "コードの画面",
  args: {
    image: code,
    src: null,
    codeText: SAMPLE_BOARD_CODE_TEXTS[code.id],
  },
};

// コードの画面を読み込んでいる間。
export const CodeLoading: Story = {
  name: "コードの画面を読み込み中",
  args: { image: code, src: null, codeText: undefined },
};

// コードの画面を読めなかったとき。
export const CodeError: Story = {
  name: "コードの画面を読めない",
  args: { image: code, src: null, codeText: null },
};
