import type { Metadata } from "next";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { PrivacyView } from "./privacy-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "保存とプライバシー | Idea Boost" };
export default function PrivacyPage() {
  // 専用環境の設定（OPERATOR_OUTCOME_ACCESS・AI_FEATURES）は実行時の vars で決まるため、毎回読む。
  const settings = getDeploymentSettings();
  return (
    <PrivacyView
      operatorOutcomeAccess={settings.operatorOutcomeAccess}
      aiFeatures={settings.aiFeatures}
    />
  );
}
