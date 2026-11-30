import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OperatorAuditListSchema } from "@/contracts/operator-audit";
import { AdminNav } from "@/features/admin";
import {
  OperatorAuditUnavailableView,
  OperatorAuditView,
} from "@/features/operator-audit";
import { apiFetch } from "@/lib/api-client";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

export const metadata: Metadata = {
  title: "運営の閲覧記録 | Idea Boost",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function OperatorAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  if (!(await getCurrentUser())) redirect("/login?next=%2Fadmin%2Faudit");
  const { cursor } = await searchParams;
  const query =
    typeof cursor === "string" && /^\d+$/.test(cursor)
      ? `?cursor=${cursor}`
      : "";
  let response: Response | null = null;
  try {
    response = await apiFetch(`/api/admin/audit${query}`, {
      cache: "no-store",
    });
  } catch {
    /* 取得失敗として表示する */
  }
  const parsed =
    response?.status === 200
      ? OperatorAuditListSchema.safeParse(await response.json())
      : null;
  const nav = (
    <AdminNav
      current="audit"
      outcomes={getDeploymentSettings().operatorOutcomeAccess}
    />
  );
  if (!parsed?.success)
    return (
      <>
        {nav}
        <OperatorAuditUnavailableView forbidden={response?.status === 403} />
      </>
    );
  return (
    <>
      {nav}
      <OperatorAuditView
        entries={parsed.data.entries}
        nextHref={
          parsed.data.nextCursor === null
            ? null
            : `/admin/audit?cursor=${parsed.data.nextCursor}`
        }
      />
    </>
  );
}
