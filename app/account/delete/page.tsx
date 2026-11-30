import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountDeletion, deleteAccount } from "@/features/auth";
import { getCurrentUser } from "@/lib/session/current-user";

export const metadata: Metadata = {
  title: "アカウントを削除する | Idea Boost",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AccountDeletionPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount%2Fdelete");
  return (
    <AccountDeletion
      principal={user.sub}
      sessionKind={user.kind}
      deleteAction={deleteAccount}
    />
  );
}
