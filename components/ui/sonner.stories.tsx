import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect } from "react";
import { toast } from "sonner";
import { Toaster } from "./sonner";

// 通知の4種類 (成功・エラー・注意・お知らせ) を並べ、文字と背景のコントラストを見比べる。
function AllKinds() {
  useEffect(() => {
    const options = { duration: Number.POSITIVE_INFINITY };
    toast.info("お知らせの通知", options);
    toast.warning("注意の通知", options);
    toast.error("エラーの通知", options);
    toast.success("ルームを作成しました", options);
    return () => {
      toast.dismiss();
    };
  }, []);
  return <Toaster position="top-center" />;
}

const meta = {
  title: "UI/Toaster",
  component: Toaster,
} satisfies Meta<typeof Toaster>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Kinds: Story = {
  render: () => <AllKinds />,
};
