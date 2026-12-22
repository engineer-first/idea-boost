import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect } from "react";
import { toast } from "sonner";
import { Toaster, useToasterPosition } from "./sonner";

type Kind = "success" | "error" | "warning" | "info";

// 通知を1件だけ出し、種類ごとの文字と背景のコントラストを確かめる。
// sonner は複数件を重ねて先頭以外を隠すため、種類ごとに story を分ける。
function OneToast({ kind, message }: { kind: Kind; message: string }) {
  useEffect(() => {
    toast[kind](message, { duration: Number.POSITIVE_INFINITY });
    return () => {
      toast.dismiss();
    };
  }, [kind, message]);
  return <Toaster position="top-center" />;
}

const meta = {
  title: "UI/Toaster",
  component: Toaster,
} satisfies Meta<typeof Toaster>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Success: Story = {
  render: () => <OneToast kind="success" message="ルームを作成しました" />,
};
export const ErrorKind: Story = {
  name: "Error",
  render: () => <OneToast kind="error" message="エラーの通知" />,
};
export const Warning: Story = {
  render: () => <OneToast kind="warning" message="注意の通知" />,
};
export const Info: Story = {
  render: () => <OneToast kind="info" message="お知らせの通知" />,
};

function CloseInsideToast() {
  useToasterPosition("top-center", { offsetTop: "8rem", closeInside: true });
  useEffect(() => {
    toast("付箋を消しました", {
      duration: Number.POSITIVE_INFINITY,
      action: { label: "元に戻す", onClick: () => {} },
    });
    return () => {
      toast.dismiss();
    };
  }, []);
  return <Toaster />;
}
// スマホ縦の盤面。× を札の右の内側に置き、操作のボタンに重ねない。
export const CloseInsideWithAction: Story = {
  render: () => <CloseInsideToast />,
};
