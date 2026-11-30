import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DataDeletionListSchema } from "@/contracts/data-deletion";
import { AdminDeletionsView, AdminNav } from "@/features/admin";
import { apiFetch } from "@/lib/api-client";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

export const metadata: Metadata = {
  title: "削除の記録 | Idea Boost",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function DataDeletionsPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  if (!(await getCurrentUser())) redirect("/login?next=%2Fadmin%2Fdeletions");
  const { cursor } = await searchParams;
  const query =
    typeof cursor === "string" && /^\d+$/.test(cursor)
      ? `?cursor=${cursor}`
      : "";
  let response: Response | null = null;
  try {
    response = await apiFetch(`/api/admin/deletions${query}`, {
      cache: "no-store",
    });
  } catch {
    /* 取得失敗として表示する */
  }
  const parsed =
    response?.status === 200
      ? DataDeletionListSchema.safeParse(await response.json())
      : null;
  return (
    <>
      <AdminNav
        current="deletions"
        outcomes={getDeploymentSettings().operatorOutcomeAccess}
      />
      {parsed?.success ? (
        <AdminDeletionsView
          state="ready"
          records={parsed.data.records}
          nextHref={
            parsed.data.nextCursor === null
              ? null
              : `/admin/deletions?cursor=${parsed.data.nextCursor}`
          }
        />
      ) : (
        <AdminDeletionsView
          state={response?.status === 403 ? "forbidden" : "unavailable"}
        />
      )}
    </>
  );
}
