// 環境ごとの設定（wrangler の vars / 環境変数）。企業ごとの専用環境で、
// 運営の閲覧・AI・音声入力・入れる人を切り替える。設定が無い環境は ideaboost.dev と同じ動き。
// Next（app Worker）と api-worker の両方が同じ規則で読む。
// 立て方と各設定の効き方は docs/operations/dedicated-environment.md。

export type DeploymentSettingsInput = {
  OPERATOR_OUTCOME_ACCESS?: string;
  AI_FEATURES?: string;
  VOICE_INPUT?: string;
  ALLOWED_EMAIL_DOMAINS?: string;
};

export type DeploymentSettings = {
  // false: 共有成果・進行記録の本文を D1 へ写さず、運営向けの閲覧 API を止める。
  operatorOutcomeAccess: boolean;
  // false: 成果画面の AI ボタンを出さず、AI の API を拒否する。
  aiFeatures: boolean;
  // false: マイ付箋の入力欄にマイクのボタンを出さない。音声は端末内で文字にし、サーバーへ送らない。
  voiceInput: boolean;
  // null は制限なし。配列なら Google アカウントのうちこのドメインだけを入れ、ゲストを禁止する。
  allowedEmailDomains: readonly string[] | null;
};

const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// 未設定・空は既定（有効）。それ以外は "enabled" だけを有効とし、書き間違いは止める側に倒す。
function isEnabled(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase() ?? "";
  return normalized === "" || normalized === "enabled";
}

function parseDomains(value: string | undefined): readonly string[] | null {
  const raw = value?.trim() ?? "";
  if (raw === "") return null;
  // 値があるのに読めるドメインが無いときは、制限なしではなく「誰も入れない」にする。
  return raw
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => DOMAIN_PATTERN.test(domain));
}

function readVar(
  input: object,
  key: keyof DeploymentSettingsInput,
): string | undefined {
  const value: unknown = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

// Worker の env（生成型に専用環境の vars は載らない）も process.env もそのまま渡せるよう、
// 任意のオブジェクトから文字列の値だけを読む。
export function readDeploymentSettings(input: object): DeploymentSettings {
  return {
    operatorOutcomeAccess: isEnabled(readVar(input, "OPERATOR_OUTCOME_ACCESS")),
    aiFeatures: isEnabled(readVar(input, "AI_FEATURES")),
    voiceInput: isEnabled(readVar(input, "VOICE_INPUT")),
    allowedEmailDomains: parseDomains(readVar(input, "ALLOWED_EMAIL_DOMAINS")),
  };
}

export function isEmailDomainAllowed(
  allowedDomains: readonly string[] | null,
  email: string | null,
): boolean {
  if (allowedDomains === null) return true;
  if (!email) return false;
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0]) return false;
  return allowedDomains.includes(parts[1]);
}
