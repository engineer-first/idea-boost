import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import * as confirm from "./alert-dialog";
import { Button } from "./button";
import * as ui from "./dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

const meta = {
  title: "UI/Dialog",
  component: ui.DialogContent,
} satisfies Meta<typeof ui.DialogContent>;

export default meta;
type Story = StoryObj<typeof meta>;

// 確認（部品 2 つ）・入力・ポップオーバーの出方と消え方がそろっていることを確かめる。
export const Default: Story = {
  render: () => (
    <div className="flex min-h-dvh flex-wrap items-start gap-4 p-6">
      <ui.AlertDialog>
        <ui.AlertDialogTrigger asChild>
          <Button variant="outline">確認を開く</Button>
        </ui.AlertDialogTrigger>
        <ui.AlertDialogContent aria-describedby={undefined}>
          <ui.AlertDialogTitle>確認の見本</ui.AlertDialogTitle>
          <ui.AlertDialogFooter>
            <ui.AlertDialogCancel>キャンセル</ui.AlertDialogCancel>
            <ui.AlertDialogAction>進む</ui.AlertDialogAction>
          </ui.AlertDialogFooter>
        </ui.AlertDialogContent>
      </ui.AlertDialog>
      <confirm.AlertDialog>
        <confirm.AlertDialogTrigger asChild>
          <Button variant="outline">狭い確認を開く</Button>
        </confirm.AlertDialogTrigger>
        <confirm.AlertDialogContent aria-describedby={undefined}>
          <confirm.AlertDialogTitle>狭い確認の見本</confirm.AlertDialogTitle>
          <confirm.AlertDialogFooter>
            <confirm.AlertDialogCancel>キャンセル</confirm.AlertDialogCancel>
            <confirm.AlertDialogAction>進む</confirm.AlertDialogAction>
          </confirm.AlertDialogFooter>
        </confirm.AlertDialogContent>
      </confirm.AlertDialog>
      <ui.Dialog>
        <ui.DialogTrigger asChild>
          <Button variant="outline">入力を開く</Button>
        </ui.DialogTrigger>
        <ui.DialogContent aria-describedby={undefined}>
          <ui.DialogTitle>入力の見本</ui.DialogTitle>
          <Button>保存</Button>
        </ui.DialogContent>
      </ui.Dialog>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">メニューを開く</Button>
        </PopoverTrigger>
        <PopoverContent aria-label="メニューの見本">
          <Button variant="ghost">項目</Button>
        </PopoverContent>
      </Popover>
    </div>
  ),
};

// 主ボタンの文字が長い確認。狭い画面では縦に積み、広い画面では同じ幅で横に並べる。
export const LongAction: Story = {
  render: () => (
    <div className="flex min-h-dvh flex-wrap items-start gap-4 p-6">
      <ui.AlertDialog>
        <ui.AlertDialogTrigger asChild>
          <Button variant="outline">確認を開く</Button>
        </ui.AlertDialogTrigger>
        <ui.AlertDialogContent aria-describedby={undefined}>
          <ui.AlertDialogTitle>確認の見本</ui.AlertDialogTitle>
          <ui.AlertDialogFooter>
            <ui.AlertDialogCancel>キャンセル</ui.AlertDialogCancel>
            <ui.AlertDialogAction>個人に戻って書き足す</ui.AlertDialogAction>
          </ui.AlertDialogFooter>
        </ui.AlertDialogContent>
      </ui.AlertDialog>
      <confirm.AlertDialog>
        <confirm.AlertDialogTrigger asChild>
          <Button variant="outline">狭い確認を開く</Button>
        </confirm.AlertDialogTrigger>
        <confirm.AlertDialogContent aria-describedby={undefined}>
          <confirm.AlertDialogTitle>狭い確認の見本</confirm.AlertDialogTitle>
          <confirm.AlertDialogFooter>
            <confirm.AlertDialogCancel>キャンセル</confirm.AlertDialogCancel>
            <confirm.AlertDialogAction>
              個人に戻って書き足す
            </confirm.AlertDialogAction>
          </confirm.AlertDialogFooter>
        </confirm.AlertDialogContent>
      </confirm.AlertDialog>
    </div>
  ),
};
