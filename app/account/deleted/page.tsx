import type { Metadata } from "next";
import { AccountDeletedView } from "@/features/auth";

export const metadata: Metadata = {
  title: "アカウントを削除しました | Idea Boost",
  robots: { index: false, follow: false },
};

export default function AccountDeletedPage() {
  return <AccountDeletedView />;
}
