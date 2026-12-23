import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CertificateCard } from "./certificate-card";

const COLORS = ["#FFE86D", "#86B4F9", "#FDC8CE", "#B7E4C7"];
const notes = (count: number) =>
  Array.from({ length: count }, (_, index) => COLORS[index % COLORS.length]);

const meta = {
  title: "Room/CertificateCard",
  component: CertificateCard,
  parameters: { layout: "centered" },
  args: {
    content: {
      label: "アイデア出し",
      title: "やりきった！",
      kind: "証明書",
      meta: ["4人", "付箋18枚", "2026.12.23"],
      noteColors: notes(18),
    },
    scale: 1.15,
    label: "アイデア出しをやりきった証明書",
    active: true,
  },
} satisfies Meta<typeof CertificateCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 触ると傾き、枠と彩紋の箔が光る。 */
export const Default: Story = {};

/** 1 人で、付箋が 1 枚だけ。 */
export const Solo: Story = {
  args: {
    content: {
      ...meta.args.content,
      meta: ["2026.12.23"],
      noteColors: notes(1),
    },
  },
};

export const English: Story = {
  args: {
    content: {
      ...meta.args.content,
      label: "Brainstorming",
      title: "We did it!",
      kind: "Certificate",
      meta: ["20 people", "120 notes", "2026.12.23"],
      noteColors: notes(120),
    },
  },
};
