"use server";

import { z } from "zod";
import {
  type DeleteSavedRoomFlowInput,
  DeleteSavedRoomFlowInputSchema,
  type SavedRoomFlow,
  SavedRoomFlowSchema,
  SavedRoomFlowsResponseSchema,
  type SaveRoomFlowInput,
  SaveRoomFlowInputSchema,
} from "@/contracts/saved-room-flows";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

// 本人が名前をつけて残した流れの読み書き。毎回ログイン中の本人と画面の本人が同じかを確かめ、
// 持ち主の決定は api-worker（session.sub）に任せる。

type Failure = { ok: false; error: string };

const ACCOUNT_CHANGED: Failure = {
  ok: false,
  error: "ログイン状態が変わりました。再読み込みしてください。",
};

async function isSameUser(expectedPrincipal: string): Promise<boolean> {
  const user = await getCurrentUser();
  return !!user && user.sub === expectedPrincipal;
}

async function errorOf(response: Response, fallback: string): Promise<Failure> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = z.object({ error: z.string().min(1) }).safeParse(body);
  return { ok: false, error: parsed.success ? parsed.data.error : fallback };
}

export async function loadSavedRoomFlows(
  expectedPrincipal: string,
): Promise<{ ok: true; flows: SavedRoomFlow[] } | Failure> {
  if (!(await isSameUser(expectedPrincipal))) return ACCOUNT_CHANGED;
  const failed: Failure = {
    ok: false,
    error: "残した流れを読めませんでした。",
  };
  try {
    const response = await apiFetch("/api/me/room-flows", {
      cache: "no-store",
    });
    if (!response.ok) return failed;
    const parsed = SavedRoomFlowsResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    return parsed.success ? { ok: true, flows: parsed.data.flows } : failed;
  } catch {
    return failed;
  }
}

export async function saveRoomFlow(
  input: SaveRoomFlowInput,
): Promise<{ ok: true; flow: SavedRoomFlow } | Failure> {
  const parsed = SaveRoomFlowInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0].message };
  if (!(await isSameUser(parsed.data.expectedPrincipal)))
    return ACCOUNT_CHANGED;
  const unknown = "残せたか確かめられませんでした。もう一度お試しください。";
  try {
    const response = await apiFetch("/api/me/room-flows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    if (!response.ok) return errorOf(response, unknown);
    const result = z
      .object({ flow: SavedRoomFlowSchema })
      .safeParse(await response.json().catch(() => null));
    return result.success
      ? { ok: true, flow: result.data.flow }
      : { ok: false, error: unknown };
  } catch {
    return { ok: false, error: unknown };
  }
}

export async function deleteSavedRoomFlow(
  input: DeleteSavedRoomFlowInput,
): Promise<{ ok: true } | Failure> {
  const parsed = DeleteSavedRoomFlowInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "入力形式が不正です。" };
  if (!(await isSameUser(parsed.data.expectedPrincipal)))
    return ACCOUNT_CHANGED;
  const unknown = "消せたか確かめられませんでした。もう一度お試しください。";
  try {
    const response = await apiFetch(`/api/me/room-flows/${parsed.data.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedPrincipal: parsed.data.expectedPrincipal,
      }),
    });
    return response.ok ? { ok: true } : errorOf(response, unknown);
  } catch {
    return { ok: false, error: unknown };
  }
}
