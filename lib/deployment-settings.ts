// Next（app Worker）側で専用環境の設定を読む。Cloudflare 上では wrangler の vars が
// process.env に入る。api-worker 側は Worker の env から同じ規則（contracts）で読む。
import {
  type DeploymentSettings,
  readDeploymentSettings,
} from "@/contracts/deployment-settings";

export function getDeploymentSettings(): DeploymentSettings {
  return readDeploymentSettings({
    OPERATOR_OUTCOME_ACCESS: process.env.OPERATOR_OUTCOME_ACCESS,
    AI_FEATURES: process.env.AI_FEATURES,
    VOICE_INPUT: process.env.VOICE_INPUT,
    ALLOWED_EMAIL_DOMAINS: process.env.ALLOWED_EMAIL_DOMAINS,
  });
}
