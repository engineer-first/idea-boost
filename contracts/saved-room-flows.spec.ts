import { describe, expect, it } from "vitest";
import { DEFAULT_ROOM_SETUP } from "./room-setup";
import {
  DeleteSavedRoomFlowInputSchema,
  SAVED_ROOM_FLOW_NAME_MAX_LENGTH,
  SAVED_ROOM_FLOWS_LIMIT,
  SavedRoomFlowsResponseSchema,
  SaveRoomFlowInputSchema,
} from "./saved-room-flows";

const principal = "11111111-1111-4111-8111-111111111111";
const flowId = "22222222-2222-4222-8222-222222222222";

// 本人が名前をつけて残した流れ。名前と設定一式だけを受け、持ち主はセッションから決める。
describe("残した流れ", () => {
  it("名前の前後の空白を除いて受け付ける", () => {
    expect(
      SaveRoomFlowInputSchema.parse({
        expectedPrincipal: principal,
        name: "  定例の30分  ",
        setup: DEFAULT_ROOM_SETUP,
      }).name,
    ).toBe("定例の30分");
  });

  it.each([
    ["空の名前", { name: "   " }],
    [
      "長すぎる名前",
      { name: "あ".repeat(SAVED_ROOM_FLOW_NAME_MAX_LENGTH + 1) },
    ],
    ["改行を含む名前", { name: "定例\n30分" }],
    ["形の違う設定", { setup: { ...DEFAULT_ROOM_SETUP, startPhase: 2 } }],
    ["持ち主の指定", { userId: principal }],
    ["ID の指定", { id: flowId }],
    ["本人の確認が無い", { expectedPrincipal: undefined }],
  ])("%sは受け付けない", (_name, change) => {
    expect(
      SaveRoomFlowInputSchema.safeParse({
        expectedPrincipal: principal,
        name: "定例",
        setup: DEFAULT_ROOM_SETUP,
        ...change,
      }).success,
    ).toBe(false);
  });

  it("消すときは、本人の確認と流れの ID だけを受ける", () => {
    expect(
      DeleteSavedRoomFlowInputSchema.safeParse({
        expectedPrincipal: principal,
        id: flowId,
      }).success,
    ).toBe(true);
    expect(
      DeleteSavedRoomFlowInputSchema.safeParse({
        expectedPrincipal: principal,
        id: "flow-1",
      }).success,
    ).toBe(false);
    expect(
      DeleteSavedRoomFlowInputSchema.safeParse({
        expectedPrincipal: principal,
        id: flowId,
        userId: principal,
      }).success,
    ).toBe(false);
  });

  it(`一覧は ${SAVED_ROOM_FLOWS_LIMIT} 件までで、持ち主は返さない`, () => {
    const flow = {
      id: flowId,
      name: "定例",
      setup: DEFAULT_ROOM_SETUP,
      createdAt: 1,
    };
    expect(
      SavedRoomFlowsResponseSchema.safeParse({ flows: [flow] }).success,
    ).toBe(true);
    expect(
      SavedRoomFlowsResponseSchema.safeParse({
        flows: [{ ...flow, userId: principal }],
      }).success,
    ).toBe(false);
    expect(
      SavedRoomFlowsResponseSchema.safeParse({
        flows: Array.from({ length: SAVED_ROOM_FLOWS_LIMIT + 1 }, () => flow),
      }).success,
    ).toBe(false);
  });
});
