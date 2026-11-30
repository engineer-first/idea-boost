// 企業ごとの専用環境で、入室・保存期間・接続元を絞る設定（wrangler の vars / 環境変数）。
// 設定が無い環境は ideaboost.dev と同じ動き。書き間違いは絞る側に倒す。
// Next（app Worker）と api-worker・RoomDO が同じ規則で読む。
// 立て方と効き方は docs/operations/access-controls.md。

export type AccessControlsInput = {
  INVITE_CODE_MAX_AGE_HOURS?: string;
  OUTCOME_RETENTION_DAYS?: string;
  IP_ALLOWLIST?: string;
};

export const OUTCOME_RETENTION_DAY_OPTIONS = [0, 30, 90, 180] as const;
export type OutcomeRetentionDays =
  (typeof OUTCOME_RETENTION_DAY_OPTIONS)[number];
export const DEFAULT_OUTCOME_RETENTION_DAYS: OutcomeRetentionDays = 180;

export type IpRange = {
  version: 4 | 6;
  network: bigint;
  prefix: number;
};

export type AccessControls = {
  // null は期限なし。ルームを作ってからこの時間を過ぎた招待コードでは新しく入れない。
  inviteCodeMaxAgeMs: number | null;
  // 共有成果・進行記録・完了ルームを残す日数。0 は会の直後に見る分（24 時間）だけ残す。
  outcomeRetentionDays: OutcomeRetentionDays;
  // null は制限なし。配列なら、この範囲の接続元だけを通す（空なら誰も通さない）。
  ipAllowlist: readonly IpRange[] | null;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function readVar(
  input: object,
  key: keyof AccessControlsInput,
): string | undefined {
  const value: unknown = (input as Record<string, unknown>)[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function parseInviteCodeMaxAge(value: string | undefined): number | null {
  if (value === undefined) return null;
  const hours = /^[1-9]\d*$/.test(value) ? Number(value) : 0;
  return hours * HOUR_MS;
}

function parseRetentionDays(value: string | undefined): OutcomeRetentionDays {
  if (value === undefined) return DEFAULT_OUTCOME_RETENTION_DAYS;
  return (
    OUTCOME_RETENTION_DAY_OPTIONS.find((days) => String(days) === value) ?? 0
  );
}

function parseIpv4(value: string): bigint | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  let result = BigInt(0);
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    result = (result << BigInt(8)) | BigInt(octet);
  }
  return result;
}

function parseIpv6(value: string): bigint | null {
  let text = value.toLowerCase();
  // 末尾の IPv4 表記（::ffff:203.0.113.1 など）を 16 進 2 組に直す。
  const v4 = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4?.[1] && v4[2]) {
    const tail = parseIpv4(v4[2]);
    if (tail === null) return null;
    text = `${v4[1]}${(tail >> BigInt(16)).toString(16)}:${(tail & BigInt(0xffff)).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...tail];
  let result = BigInt(0);
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    result = (result << BigInt(16)) | BigInt(Number.parseInt(group, 16));
  }
  return result;
}

function parseIp(value: string): { version: 4 | 6; address: bigint } | null {
  if (value.includes(":")) {
    const address = parseIpv6(value);
    return address === null ? null : { version: 6, address };
  }
  const address = parseIpv4(value);
  return address === null ? null : { version: 4, address };
}

function bits(version: 4 | 6): number {
  return version === 4 ? 32 : 128;
}

function mask(version: 4 | 6, prefix: number): bigint {
  const width = BigInt(bits(version));
  const all = (BigInt(1) << width) - BigInt(1);
  return (all >> BigInt(prefix)) ^ all;
}

function parseRange(value: string): IpRange | null {
  const [ip, prefixText, ...rest] = value.split("/");
  if (!ip || rest.length > 0) return null;
  const parsed = parseIp(ip);
  if (!parsed) return null;
  const max = bits(parsed.version);
  if (prefixText !== undefined && !/^\d{1,3}$/.test(prefixText)) return null;
  const prefix = prefixText === undefined ? max : Number(prefixText);
  if (prefix > max) return null;
  return {
    version: parsed.version,
    network: parsed.address & mask(parsed.version, prefix),
    prefix,
  };
}

function parseIpAllowlist(value: string | undefined): IpRange[] | null {
  if (value === undefined) return null;
  // 値があるのに読める範囲が無いときは、制限なしではなく「誰も通さない」にする。
  return value
    .split(",")
    .map((entry) => parseRange(entry.trim()))
    .filter((range): range is IpRange => range !== null);
}

// Worker の env（生成型に専用環境の vars は載らない）も process.env もそのまま渡せるよう、
// 任意のオブジェクトから文字列の値だけを読む。
export function readAccessControls(input: object): AccessControls {
  return {
    inviteCodeMaxAgeMs: parseInviteCodeMaxAge(
      readVar(input, "INVITE_CODE_MAX_AGE_HOURS"),
    ),
    outcomeRetentionDays: parseRetentionDays(
      readVar(input, "OUTCOME_RETENTION_DAYS"),
    ),
    ipAllowlist: parseIpAllowlist(readVar(input, "IP_ALLOWLIST")),
  };
}

export function isIpAllowed(
  allowlist: readonly IpRange[] | null,
  ip: string | null,
): boolean {
  if (allowlist === null) return true;
  if (!ip) return false;
  const parsed = parseIp(ip.trim());
  if (!parsed) return false;
  // IPv4 射影の IPv6（::ffff:a.b.c.d）は IPv4 として比べる。
  const candidate =
    parsed.version === 6 && parsed.address >> BigInt(32) === BigInt(0xffff)
      ? { version: 4 as const, address: parsed.address & BigInt(0xffffffff) }
      : parsed;
  return allowlist.some(
    (range) =>
      range.version === candidate.version &&
      (candidate.address & mask(range.version, range.prefix)) === range.network,
  );
}

export function isInviteCodeExpired(
  roomCreatedAt: number,
  maxAgeMs: number | null,
  now = Date.now(),
): boolean {
  return maxAgeMs !== null && now - roomCreatedAt >= maxAgeMs;
}

// 0 日でも、完了直後の成果画面と進行中のルームが動くよう 24 時間は残す。
// 作業中のルームも最後の利用から 24 時間の無接続で閉じるため、これより短くしない。
export function outcomeRetentionMs(days: OutcomeRetentionDays): number {
  return days === 0 ? DAY_MS : days * DAY_MS;
}
