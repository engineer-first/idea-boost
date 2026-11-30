// 企業向けの専用環境で、入室・保存期間・接続元を絞る設定の読み方。
// 未設定は ideaboost.dev と同じ動き、書き間違いは絞る側に倒す。
import { describe, expect, it } from "vitest";
import {
  isInviteCodeExpired,
  isIpAllowed,
  OUTCOME_RETENTION_DAY_OPTIONS,
  outcomeRetentionMs,
  readAccessControls,
} from "@/contracts/access-controls";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("readAccessControls", () => {
  it("未設定なら今の動き（招待コードの期限なし・180日保存・接続元の制限なし）", () => {
    expect(readAccessControls({})).toEqual({
      inviteCodeMaxAgeMs: null,
      outcomeRetentionDays: 180,
      ipAllowlist: null,
    });
  });

  it("空文字も未設定と同じに扱う", () => {
    expect(
      readAccessControls({
        INVITE_CODE_MAX_AGE_HOURS: " ",
        OUTCOME_RETENTION_DAYS: "",
        IP_ALLOWLIST: "",
      }),
    ).toEqual(readAccessControls({}));
  });

  it("招待コードの期限を時間で読む", () => {
    expect(
      readAccessControls({ INVITE_CODE_MAX_AGE_HOURS: "24" })
        .inviteCodeMaxAgeMs,
    ).toBe(24 * HOUR);
  });

  it("招待コードの期限の書き間違いは、すぐ期限切れ（誰も新しく入れない）にする", () => {
    for (const value of ["abc", "-1", "1.5", "0"])
      expect(
        readAccessControls({ INVITE_CODE_MAX_AGE_HOURS: value })
          .inviteCodeMaxAgeMs,
      ).toBe(0);
  });

  it("保存期間は 0・30・90・180 日から選べる", () => {
    expect(OUTCOME_RETENTION_DAY_OPTIONS).toEqual([0, 30, 90, 180]);
    for (const days of OUTCOME_RETENTION_DAY_OPTIONS)
      expect(
        readAccessControls({ OUTCOME_RETENTION_DAYS: String(days) })
          .outcomeRetentionDays,
      ).toBe(days);
  });

  it("選べない保存期間は、いちばん短い 0 日に倒す", () => {
    for (const value of ["365", "7", "abc"])
      expect(
        readAccessControls({ OUTCOME_RETENTION_DAYS: value })
          .outcomeRetentionDays,
      ).toBe(0);
  });

  it("IP 許可リストは CIDR と単独の IP をカンマ区切りで読む", () => {
    const { ipAllowlist } = readAccessControls({
      IP_ALLOWLIST: "203.0.113.0/24, 198.51.100.7 ,2001:db8::/32",
    });
    expect(ipAllowlist).toHaveLength(3);
  });

  it("IP 許可リストに読める範囲が 1 つも無いときは、誰も通さない", () => {
    const { ipAllowlist } = readAccessControls({ IP_ALLOWLIST: "abc,1.2.3/8" });
    expect(ipAllowlist).toEqual([]);
    expect(isIpAllowed(ipAllowlist, "203.0.113.5")).toBe(false);
  });

  it("Worker の env のように他の型の値が混ざっていても文字列だけを読む", () => {
    expect(
      readAccessControls({ DB: {}, INVITE_CODE_MAX_AGE_HOURS: 3 }),
    ).toEqual(readAccessControls({}));
  });
});

describe("isIpAllowed", () => {
  const { ipAllowlist } = readAccessControls({
    IP_ALLOWLIST: "203.0.113.0/24,198.51.100.7,2001:db8:abcd::/48",
  });

  it("設定が無ければ誰でも通す", () => {
    expect(isIpAllowed(null, "192.0.2.1")).toBe(true);
    expect(isIpAllowed(null, null)).toBe(true);
  });

  it("IPv4 の範囲と単独の IP を判定する", () => {
    expect(isIpAllowed(ipAllowlist, "203.0.113.0")).toBe(true);
    expect(isIpAllowed(ipAllowlist, "203.0.113.255")).toBe(true);
    expect(isIpAllowed(ipAllowlist, "203.0.114.1")).toBe(false);
    expect(isIpAllowed(ipAllowlist, "198.51.100.7")).toBe(true);
    expect(isIpAllowed(ipAllowlist, "198.51.100.8")).toBe(false);
  });

  it("IPv6 の範囲を判定する（省略表記も読む）", () => {
    expect(isIpAllowed(ipAllowlist, "2001:db8:abcd:12::1")).toBe(true);
    expect(isIpAllowed(ipAllowlist, "2001:DB8:ABCD::")).toBe(true);
    expect(isIpAllowed(ipAllowlist, "2001:db8:abce::1")).toBe(false);
  });

  it("IPv4 の範囲は IPv4 射影の IPv6 表記でも判定する", () => {
    expect(isIpAllowed(ipAllowlist, "::ffff:203.0.113.9")).toBe(true);
  });

  it("接続元が分からない・読めないときは通さない", () => {
    expect(isIpAllowed(ipAllowlist, null)).toBe(false);
    expect(isIpAllowed(ipAllowlist, "not-an-ip")).toBe(false);
    expect(isIpAllowed(ipAllowlist, "203.0.113.1.5")).toBe(false);
  });

  it("/0 はすべての同じ種類のアドレスを通す", () => {
    const all = readAccessControls({ IP_ALLOWLIST: "0.0.0.0/0" }).ipAllowlist;
    expect(isIpAllowed(all, "8.8.8.8")).toBe(true);
    expect(isIpAllowed(all, "2001:db8::1")).toBe(false);
  });
});

describe("isInviteCodeExpired", () => {
  it("期限の設定が無ければ切れない", () => {
    expect(isInviteCodeExpired(0, null, 400 * DAY)).toBe(false);
  });

  it("ルームを作ってから期限を過ぎたら切れる", () => {
    expect(isInviteCodeExpired(0, 24 * HOUR, 24 * HOUR - 1)).toBe(false);
    expect(isInviteCodeExpired(0, 24 * HOUR, 24 * HOUR)).toBe(true);
  });
});

describe("outcomeRetentionMs", () => {
  it("日数をミリ秒にする", () => {
    expect(outcomeRetentionMs(30)).toBe(30 * DAY);
    expect(outcomeRetentionMs(180)).toBe(180 * DAY);
  });

  it("0 日は、会の直後に結果を見られるよう 24 時間だけ残す", () => {
    expect(outcomeRetentionMs(0)).toBe(DAY);
  });
});
