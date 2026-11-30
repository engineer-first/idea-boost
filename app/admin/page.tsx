import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAccessControls } from "@/contracts/access-controls";
import { AdminNav, AdminOverview } from "@/features/admin";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

export const metadata: Metadata = {
  title: "管理の概要 | Idea Boost",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await getCurrentUser())) redirect("/login?next=%2Fadmin");
  return (
    <>
      <AdminNav
        current="overview"
        outcomes={getDeploymentSettings().operatorOutcomeAccess}
      />
      <AdminOverview
        retentionDays={
          readAccessControls({
            OUTCOME_RETENTION_DAYS: process.env.OUTCOME_RETENTION_DAYS,
          }).outcomeRetentionDays
        }
      />
    </>
  );
}
