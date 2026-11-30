import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAccessControls } from "@/contracts/access-controls";
import { AdminContextSchema } from "@/contracts/admin-overview";
import { AdminNav, AdminOutcomesUnavailable } from "@/features/admin";
import {
  outcomeHref,
  readOutcomeFilters,
  SharedOutcomes,
} from "@/features/shared-outcomes";
import { apiFetch } from "@/lib/api-client";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";
export const metadata: Metadata = {
  title: "共有成果 | Idea Boost",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";
export default async function SharedOutcomesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await getCurrentUser())) {
    const values = await searchParams;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values))
      if (typeof value === "string") params.set(key, value);
    const next = outcomeHref(
      readOutcomeFilters(params),
      params.get("roomId") ?? undefined,
    );
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  // 運営が成果を読まない設定の環境では、一覧を出さずにそのことを伝える。
  if (!getDeploymentSettings().operatorOutcomeAccess)
    return (
      <>
        <AdminNav current="outcomes" outcomes={false} />
        <AdminOutcomesUnavailable />
      </>
    );
  return (
    <>
      <AdminNav current="outcomes" />
      <SharedOutcomes
        canDelete={await canDeleteRooms()}
        retentionDays={
          readAccessControls({
            OUTCOME_RETENTION_DAYS: process.env.OUTCOME_RETENTION_DAYS,
          }).outcomeRetentionDays
        }
      />
    </>
  );
}

// 削除のボタンは管理者資格がある人だけに出す。確かめられないときは出さない
// （削除の API 自体も毎回権限を確かめる）。
async function canDeleteRooms(): Promise<boolean> {
  try {
    const response = await apiFetch("/api/admin/context", {
      cache: "no-store",
    });
    if (!response.ok) return false;
    const parsed = AdminContextSchema.safeParse(await response.json());
    return parsed.success && parsed.data.permissions.manageAccess;
  } catch {
    return false;
  }
}
