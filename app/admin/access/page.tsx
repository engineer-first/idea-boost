import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccessManagement } from "@/features/access";
import { AdminNav } from "@/features/admin";
import { apiFetch } from "@/lib/api-client";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

export const metadata: Metadata = {
  title: "閲覧権限管理 | Idea Boost",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AccessPage() {
  if (!(await getCurrentUser())) redirect("/login?next=%2Fadmin%2Faccess");
  let status = 503;
  try {
    status = (await apiFetch("/api/admin/access", { cache: "no-store" }))
      .status;
  } catch {
    /* 接続エラーを表示する */
  }
  if (status !== 200)
    return (
      <>
        <AdminNav
          current="access"
          outcomes={getDeploymentSettings().operatorOutcomeAccess}
        />
        <main className="px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <h1 className="text-2xl font-semibold">閲覧権限管理</h1>
            <p role="alert" className="mt-4">
              {status === 403
                ? "この画面の管理権限がありません。"
                : "権限情報を取得できませんでした。"}
            </p>
          </div>
        </main>
      </>
    );
  return (
    <>
      <AdminNav
        current="access"
        outcomes={getDeploymentSettings().operatorOutcomeAccess}
      />
      <AccessManagement />
    </>
  );
}
