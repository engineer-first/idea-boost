import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  IDEA_MAP_AXIS_LABEL_MAX_LENGTH,
  IdeaMapSettingsSchema,
} from "./idea-map-settings";
import { ServerMessageSchema } from "./server-messages";

const operationId = "11111111-1111-4111-8111-111111111111";

describe("2軸マップの設定（軸の名前と背景の型）", () => {
  it("既定は、軸の名前を変えず（いまの価値×実現のしやすさ）、方眼の背景", () => {
    expect(DEFAULT_IDEA_MAP_SETTINGS).toEqual({
      axisLabels: null,
      background: "grid",
    });
  });

  it("軸の名前は前後の空白を除いて1〜12文字だけを受理する", () => {
    expect(IDEA_MAP_AXIS_LABEL_MAX_LENGTH).toBe(12);
    expect(
      IdeaMapSettingsSchema.parse({
        axisLabels: { y: "  効果 ", x: "手軽さ" },
        background: "cross",
      }),
    ).toEqual({ axisLabels: { y: "効果", x: "手軽さ" }, background: "cross" });
    for (const label of ["", "   ", "あ".repeat(13), 5, null]) {
      expect(
        IdeaMapSettingsSchema.safeParse({
          axisLabels: { y: label, x: "手軽さ" },
          background: "grid",
        }).success,
      ).toBe(false);
    }
  });

  it("背景の型は方眼・十字だけ・なしの3つだけを受理する", () => {
    for (const background of ["grid", "cross", "plain"]) {
      expect(
        IdeaMapSettingsSchema.safeParse({ axisLabels: null, background })
          .success,
      ).toBe(true);
    }
    for (const background of ["gradient", "", null, undefined]) {
      expect(
        IdeaMapSettingsSchema.safeParse({ axisLabels: null, background })
          .success,
      ).toBe(false);
    }
  });

  it("変更の送信と、全員への通知と、入室時の状態に載る", () => {
    const settings = {
      axisLabels: { y: "重要", x: "緊急" },
      background: "plain",
    };
    expect(
      ClientMessageSchema.safeParse({
        type: "room:idea-map-settings",
        settings,
        operationId,
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "room:idea-map-settings",
        settings,
        operationId,
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      ServerMessageSchema.safeParse({
        type: "room:idea-map-settings-changed",
        ideaMapSettings: settings,
        operationId,
      }).success,
    ).toBe(true);
    const snapshot = ServerMessageSchema.parse({
      type: "snapshot",
      notes: [],
      members: [],
      phase: { kind: "lobby" },
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_700_000_000_000,
      ideaMapSettings: settings,
    });
    expect(snapshot).toMatchObject({ ideaMapSettings: settings });
  });
});
