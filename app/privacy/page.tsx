import type { Metadata } from "next";
import { readAccessControls } from "@/contracts/access-controls";
import { getSiteOperator } from "@/features/landing";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { PrivacyView } from "./privacy-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "保存とプライバシー | Idea Boost" };
export default function PrivacyPage() {
  // 専用環境の設定（OPERATOR_OUTCOME_ACCESS・AI_FEATURES・VOICE_INPUT・OUTCOME_RETENTION_DAYS）は
  // 実行時の vars で決まるため、毎回読む。
  const settings = getDeploymentSettings();
  const { outcomeRetentionDays } = readAccessControls({
    OUTCOME_RETENTION_DAYS: process.env.OUTCOME_RETENTION_DAYS,
  });
  return (
    <PrivacyView
      operatorOutcomeAccess={settings.operatorOutcomeAccess}
      aiFeatures={settings.aiFeatures}
      voiceInput={settings.voiceInput}
      outcomeRetentionDays={outcomeRetentionDays}
      operator={getSiteOperator()}
    />
  );
}
