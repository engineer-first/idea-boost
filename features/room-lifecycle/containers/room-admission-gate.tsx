"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  consumeRoomEntry,
  type GuestRoomEntryResult,
  RoomAdmissionContext,
  RoomArrivalContext,
  refreshAccountRoomEntry,
} from "@/features/auth";
import { takePendingRoomEntry } from "@/lib/room-client/entry-tab-storage";
import { lifecycleNotify } from "../logic/lifecycle-notify";
import { markRoomCreationOpened } from "../logic/room-creation-storage";
import {
  getRoomEntryTabId,
  matchesRoomEntryTab,
} from "../logic/room-entry-tab";
import { GuestEntryRefresh } from "./guest-entry-refresh";
import { RoomReauthentication } from "./room-reauthentication";

export type RoomAdmissionGateProps = {
  roomId: string;
  departure?: { operationId?: string; exitedRoomNames?: string[] };
  sessionKind?: "guest" | "account";
  onRefreshed?: () => void;
  refreshAction?: (roomId: string) => Promise<GuestRoomEntryResult>;
  stage?: "lobby" | "board";
  entryToken?: string;
  entryTabId?: string;
  children: ReactNode;
  fallback?: ReactNode;
  /** 入室を確かめる間に、fallback と確認中の箱の代わりに出す画面。前後の待ちと同じ形を続けるときに渡す。 */
  pending?: ReactNode;
  freshAdmission?: string;
  allowFreshEntry?: boolean;
};

export function RoomAdmissionGate({
  roomId,
  departure,
  sessionKind,
  onRefreshed,
  refreshAction,
  stage = "board",
  entryToken,
  entryTabId,
  children,
  fallback,
  pending,
  freshAdmission,
  allowFreshEntry = false,
}: RoomAdmissionGateProps) {
  const t = useTranslations("app.notifications") as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const [result, setResult] = useState<{
    ok: boolean;
    admission?: string;
  } | null>(null);
  const request = useRef<Promise<{ ok: boolean; admission?: string }> | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    let tabId: string;
    try {
      tabId = entryTabId ?? getRoomEntryTabId();
    } catch {
      setResult({ ok: allowFreshEntry, admission: freshAdmission });
      return;
    }
    if (!entryToken || !matchesRoomEntryTab(tabId)) {
      setResult({ ok: allowFreshEntry, admission: freshAdmission });
      return;
    }
    if (!request.current && !takePendingRoomEntry(entryToken)) {
      setResult({ ok: allowFreshEntry, admission: freshAdmission });
      return;
    }
    // StrictModeのeffect再実行も同じ一回消費要求を待つ。
    request.current ??= consumeRoomEntry(
      entryToken,
      roomId,
      tabId,
      stage,
    ).catch(() => ({ ok: false }));
    void request.current.then((value) => {
      if (active)
        setResult(
          value.ok ? value : { ok: allowFreshEntry, admission: freshAdmission },
        );
    });
    return () => {
      active = false;
    };
  }, [entryToken, entryTabId, roomId, stage, allowFreshEntry, freshAdmission]);

  // 前のルームから抜けて入ったときの案内。入った先の画面が上の欄に出す。
  const [arrival, setArrival] = useState<string | null>(null);
  const arrivalNotice = useMemo(
    () =>
      arrival ? { message: arrival, onDismiss: () => setArrival(null) } : null,
    [arrival],
  );
  const admission =
    result ??
    (!entryToken ? { ok: allowFreshEntry, admission: freshAdmission } : null);
  useEffect(() => {
    if (admission?.ok) {
      markRoomCreationOpened(roomId);
      lifecycleNotify.rememberDeparture(
        roomId,
        departure?.operationId,
        departure?.exitedRoomNames,
      );
      const message = lifecycleNotify.arrived(roomId, t);
      if (message) setArrival(message);
    }
  }, [admission?.ok, roomId, departure, t]);

  if (!result && entryToken) {
    if (pending) return pending;
    return (
      <>
        {fallback}
        <p
          role="status"
          className={
            stage === "lobby"
              ? "sr-only"
              : "fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md rounded-xl bg-background p-6 text-center shadow-tool"
          }
        >
          ルームを確認しています…
        </p>
      </>
    );
  }
  if (!admission?.ok) {
    return (
      <>
        {fallback}
        {sessionKind === "guest" || sessionKind === "account" ? (
          <GuestEntryRefresh
            roomId={roomId}
            onRefreshed={onRefreshed}
            refreshAction={
              refreshAction ??
              (sessionKind === "account" ? refreshAccountRoomEntry : undefined)
            }
          />
        ) : (
          <RoomReauthentication operation={{ kind: "return", roomId }} />
        )}
      </>
    );
  }
  return (
    <RoomAdmissionContext.Provider value={admission.admission}>
      <RoomArrivalContext.Provider value={arrivalNotice}>
        {children}
      </RoomArrivalContext.Provider>
    </RoomAdmissionContext.Provider>
  );
}
