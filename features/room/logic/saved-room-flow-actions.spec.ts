// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  currentUser: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.apiFetch }));
vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: mocks.currentUser,
}));

import {
  deleteSavedRoomFlow,
  loadSavedRoomFlows,
  saveRoomFlow,
} from "./saved-room-flow-actions";

const principal = "11111111-1111-4111-8111-111111111111";
const flow = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "定例",
  setup: DEFAULT_ROOM_SETUP,
  createdAt: 1,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.currentUser.mockResolvedValue({ sub: principal });
});

describe("残した流れの読み書き", () => {
  it("ログインしている人が変わっていたら、API を呼ばない", async () => {
    mocks.currentUser.mockResolvedValue({
      sub: "33333333-3333-4333-8333-333333333333",
    });
    await expect(loadSavedRoomFlows(principal)).resolves.toMatchObject({
      ok: false,
    });
    await expect(
      saveRoomFlow({
        expectedPrincipal: principal,
        name: "定例",
        setup: DEFAULT_ROOM_SETUP,
      }),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      deleteSavedRoomFlow({ expectedPrincipal: principal, id: flow.id }),
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("名前が空なら、API を呼ばずに理由を返す", async () => {
    await expect(
      saveRoomFlow({
        expectedPrincipal: principal,
        name: " ",
        setup: DEFAULT_ROOM_SETUP,
      }),
    ).resolves.toEqual({ ok: false, error: "名前を入力してください。" });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("一覧を読み、形の違う応答は失敗として扱う", async () => {
    mocks.apiFetch.mockResolvedValueOnce(Response.json({ flows: [flow] }));
    await expect(loadSavedRoomFlows(principal)).resolves.toEqual({
      ok: true,
      flows: [flow],
    });
    mocks.apiFetch.mockResolvedValueOnce(
      Response.json({ flows: [{ ...flow, userId: principal }] }),
    );
    await expect(loadSavedRoomFlows(principal)).resolves.toMatchObject({
      ok: false,
    });
  });

  it("残すと、残した流れを返す。上限などの理由は API の言葉で伝える", async () => {
    mocks.apiFetch.mockResolvedValueOnce(
      Response.json({ flow }, { status: 201 }),
    );
    await expect(
      saveRoomFlow({
        expectedPrincipal: principal,
        name: "定例",
        setup: DEFAULT_ROOM_SETUP,
      }),
    ).resolves.toEqual({ ok: true, flow });
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      "/api/me/room-flows",
      expect.objectContaining({ method: "POST" }),
    );
    const error =
      "残せる流れは10件までです。使わない流れを消してから残してください。";
    mocks.apiFetch.mockResolvedValueOnce(
      Response.json({ error }, { status: 409 }),
    );
    await expect(
      saveRoomFlow({
        expectedPrincipal: principal,
        name: "定例",
        setup: DEFAULT_ROOM_SETUP,
      }),
    ).resolves.toEqual({ ok: false, error });
  });

  it("消すときは、その流れの ID の所へ本人の確認だけを送る", async () => {
    mocks.apiFetch.mockResolvedValueOnce(Response.json({ deleted: true }));
    await expect(
      deleteSavedRoomFlow({ expectedPrincipal: principal, id: flow.id }),
    ).resolves.toEqual({ ok: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      `/api/me/room-flows/${flow.id}`,
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ expectedPrincipal: principal }),
      }),
    );
  });

  it("通信に失敗しても、結果が分からないことを伝える", async () => {
    mocks.apiFetch.mockRejectedValue(new Error("ネットワーク障害"));
    await expect(
      deleteSavedRoomFlow({ expectedPrincipal: principal, id: flow.id }),
    ).resolves.toMatchObject({ ok: false });
  });
});
