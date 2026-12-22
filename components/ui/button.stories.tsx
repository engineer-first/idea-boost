import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ArrowRight, Settings } from "lucide-react";
import { Button } from "./button";

const meta = {
  title: "UI/Button",
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

// 種類と大きさの一覧。押した時の縮み方と、端を押してもクリックになることを確かめる。
export const Default: Story = {
  render: () => (
    <div className="flex max-w-xl flex-wrap items-center gap-6 p-6">
      <Button size="lg">
        次へ <ArrowRight aria-hidden="true" />
      </Button>
      <Button>保存する</Button>
      <Button variant="outline">コピー</Button>
      <Button variant="secondary">キャンセル</Button>
      <Button variant="ghost">あとで</Button>
      <Button variant="destructive">削除する</Button>
      <Button size="sm">小さい</Button>
      <Button size="xs">最小</Button>
      <Button size="icon" variant="outline" aria-label="設定">
        <Settings aria-hidden="true" />
      </Button>
      <Button variant="outline" aria-haspopup="dialog">
        メニュー
      </Button>
      <Button className="h-12 w-full">参加する</Button>
      <Button disabled>押せない</Button>
    </div>
  ),
};
