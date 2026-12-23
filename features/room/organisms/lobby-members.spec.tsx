import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { LobbyMembers } from "./lobby-members";
import { buildLobbyMembers } from "./lobby-members.fixture";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

const ME = "11111111-1111-4111-8111-111111111111";

function renderPeer({
  connected,
  sameName,
}: {
  connected: boolean;
  sameName: boolean;
}) {
  const [me, peer] = buildLobbyMembers(2, ME);
  const members = [
    { ...me, name: sameName ? "Hana" : "Taro" },
    { ...peer, name: "Hana", color: "blue" as const },
  ];
  render(
    <LobbyMembers
      members={members}
      currentUserId={ME}
      disabled={false}
      connectedUserIds={connected ? [ME, peer.userId] : [ME]}
      onSelectMember={vi.fn()}
    />,
  );
  return screen.getByRole("button", { name: /^Hana/ });
}

describe("LobbyMembers", () => {
  // 見えている文字で音声操作できるようにする（WCAG 2.5.3）。
  it.each([
    ["ja", true, false, "Hana：ルームから外す"],
    ["ja", false, false, "Hana（接続切れ）：ルームから外す"],
    ["ja", true, true, "Hana（青）：ルームから外す"],
    ["ja", false, true, "Hana（接続切れ 青）：ルームから外す"],
    ["en", true, false, "Hana: remove from room"],
    ["en", false, false, "Hana (Disconnected): remove from room"],
    ["en", true, true, "Hana (Blue): remove from room"],
    ["en", false, true, "Hana (Disconnected Blue): remove from room"],
  ] as const)(
    "%s の表示で、接続=%s・同じ名前がいる=%s の人のボタンの名前は「%s」",
    (locale, connected, sameName, name) => {
      language.value = locale;
      expect(renderPeer({ connected, sameName })).toHaveAccessibleName(name);
    },
  );
});
