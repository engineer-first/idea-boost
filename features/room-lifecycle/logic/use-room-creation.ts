"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { RoomEntryOperation } from "@/contracts/room-entry";
import type {
  ParticipationConfirmation,
  ParticipationResult,
} from "@/contracts/room-participation";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import {
  type PendingRoomStart,
  savePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";
import {
  discardEarlyRoomSockets,
  openRoomSocketEarly,
  renameEarlyRoomSocket,
} from "@/lib/room-client/room-client";
import {
  roomCreationWebSocketUrl,
  roomWebSocketUrl,
} from "@/lib/room-client/ws-url";
import {
  createRoom,
  issueRoomCreation,
  queryRoomCreation,
  returnToRoom,
} from "./actions";
import { entryDestination } from "./entry-destination";
import { lifecycleNotify } from "./lifecycle-notify";
import {
  isRoomCreationSelected,
  markRoomCreationSubmitted,
  notifyRoomCreations,
  type RoomCreationIntent,
  readRoomCreationIntent,
  saveRoomCreationIntent,
  saveRoomCreationResult,
  subscribeRoomCreations,
  updateRoomCreationIntent,
  wasRoomCreationOpened,
} from "./room-creation-storage";

const RETRY_MESSAGE = "ルームを開けませんでした。もう一度お試しください。";
export type RoomCreationControls = {
  switching?:
    | ParticipationConfirmation
    | Extract<ParticipationResult, { kind: "pending" | "rejected" }>;
  onSwitchReady: (roomId: string) => Promise<void>;
  reauthentication?: RoomEntryOperation;
  onCancelReauthentication: () => void;
  pending: boolean;
  /** 新しいルームを作って、その開始待ちへ移る間。前回の続きを開くとき・失敗後のやり直しは含めない。 */
  opening: boolean;
  onSubmit: (name: string, start?: PendingRoomStart) => void;
  intentName?: string;
  message?: string;
};

// ルームへの接続（握手）を、作成と並べて張り始める。つながるのは作成が終わって本人が入った後で、
// 作れなければ捨てる。つながらなくても、移った先の画面が今までどおり張る。
async function createConnecting(
  input: Parameters<typeof createRoom>[0],
): Promise<Awaited<ReturnType<typeof createRoom>>> {
  const creating = createRoom(input);
  const socketUrl = roomCreationWebSocketUrl(input.requestId);
  openRoomSocketEarly(socketUrl);
  let roomId: string | undefined;
  try {
    const result = await creating;
    // 入室の控えが付くのは、作成の中でセッションを延ばしたとき。先に張った接続は延ばす前の期限を
    // 持つので使わず、移る直前に新しいセッションで張り直す（entryDestination）。
    if (result.ok && !result.entryToken) roomId = result.roomId;
    return result;
  } finally {
    if (roomId) renameEarlyRoomSocket(socketUrl, roomWebSocketUrl(roomId));
    else discardEarlyRoomSockets(socketUrl);
  }
}

// 前回の控えを続けず、新しいルームを作るか。一度開いたルームや旧形式の成功控えは持ち越さない。
function startsNewRoom(
  intent: RoomCreationIntent | null,
  attemptedRequestId: string | undefined,
): boolean {
  return (
    !intent ||
    intent.state === "closed" ||
    intent.state === "expired" ||
    (!!intent.roomId &&
      (!intent.unopened || wasRoomCreationOpened(intent.roomId))) ||
    (intent.state === "prepared" && attemptedRequestId !== intent.requestId)
  );
}

export function useRoomCreation(currentUserId?: string): RoomCreationControls {
  const router = useRouter();
  // 選んだ流れの見本。前のルームからの移動を待って作った場合も、作った部屋へ控える。
  const chosenRecipe = useRef<PendingRoomStart | undefined>(undefined);
  const [switching, setSwitching] =
    useState<RoomCreationControls["switching"]>();
  const [reauthentication, setReauthentication] =
    useState<RoomEntryOperation>();
  const [pending, startTransition] = useTransition();
  const [navigating, setNavigating] = useState(false);
  const [opening, setOpening] = useState(false);
  const [submittedName, setSubmittedName] = useState<string>();
  const [intent, setIntent] = useState<RoomCreationIntent | null>(null);
  const [message, setMessage] = useState<string>();
  const [loadedPrincipal, setLoadedPrincipal] = useState<string>();
  const actor = useRef(currentUserId);
  actor.current = currentUserId;
  const generation = useRef(0);
  const submitting = useRef(false);
  const storageAvailable = useRef(true);
  const attempted = useRef<string | undefined>(undefined);
  const navigationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let live = true;
    const turn = ++generation.current;
    storageAvailable.current = true;
    attempted.current = undefined;
    setIntent(null);
    setLoadedPrincipal(undefined);
    setNavigating(false);
    setOpening(false);
    setSubmittedName(undefined);
    setReauthentication(undefined);
    setSwitching(undefined);
    setMessage(undefined);
    let readTurn = 0;
    async function refresh() {
      const read = ++readTurn;
      try {
        const saved = currentUserId
          ? await readRoomCreationIntent(currentUserId)
          : null;
        if (live && turn === generation.current && read === readTurn)
          setIntent(saved);
      } catch {
        // 保存禁止でも、この画面で発行したIDはメモリに保持して再試行する。
        if (live && turn === generation.current)
          storageAvailable.current = false;
      }
      if (live && turn === generation.current && read === readTurn)
        setLoadedPrincipal(currentUserId);
    }
    void refresh();
    const unsubscribe = subscribeRoomCreations(() => {
      if (storageAvailable.current && !submitting.current) void refresh();
    });
    return () => {
      live = false;
      generation.current++;
      unsubscribe();
      if (navigationTimer.current) clearTimeout(navigationTimer.current);
    };
  }, [currentUserId]);

  function handleSubmit(name: string, recipeId?: PendingRoomStart) {
    if (
      submitting.current ||
      navigating ||
      !currentUserId ||
      loadedPrincipal !== currentUserId
    )
      return;
    const principal = currentUserId,
      turn = generation.current;
    const sameActor = () =>
      actor.current === principal && generation.current === turn;
    submitting.current = true;
    chosenRecipe.current = recipeId;
    setSubmittedName(name);
    setMessage(undefined);
    setOpening(startsNewRoom(intent, attempted.current));
    startTransition(async () => {
      let next = intent;
      let activeRequestId = intent?.requestId ?? null;
      // 作成と並べて張った接続。移らずに終わったら捨て、張った本人以外に引き継がせない。
      let connectedRoomId: string | undefined;
      let moved = false;
      async function persist<T>(
        operation: () => Promise<T>,
        fallback: T,
      ): Promise<T> {
        if (!storageAvailable.current) return fallback;
        try {
          return await operation();
        } catch {
          if (sameActor()) storageAvailable.current = false;
          return fallback;
        }
      }
      const selected = async () => {
        if (!sameActor() || !next) return false;
        const candidate = next;
        const current = await persist(
          () =>
            isRoomCreationSelected(
              principal,
              candidate.requestId,
              candidate.generation,
            ),
          true,
        );
        return current && sameActor();
      };
      try {
        let recoveredDestination:
          | Awaited<ReturnType<typeof returnToRoom>>
          | undefined;
        if (!attempted.current) {
          next = await persist(() => readRoomCreationIntent(principal), next);
          if (!sameActor()) return;
          activeRequestId = next?.requestId ?? null;
          setIntent(next);
        }
        if (startsNewRoom(next, attempted.current)) next = null;
        // ほかのタブの控えを続けると分かったら、行き先が開始待ちとは限らない。
        else setOpening(false);
        // 終了・期限切れが判明した前回分は選択から外して新規発行する。
        if (next && !next.roomId) {
          const query = await queryRoomCreation(principal, next.requestId);
          if (!(await selected())) return;
          if (!query.ok) {
            setMessage(RETRY_MESSAGE);
            return;
          }
          if (query.status.kind === "ready") {
            const recovered = {
              ...next,
              state: "known" as const,
              roomId: query.status.roomId,
              name: "",
              unopened: true,
            };
            const previous = next;
            const recoveredRoomId = query.status.roomId;
            next = await persist(
              () =>
                saveRoomCreationResult(principal, previous, recoveredRoomId),
              recovered,
            );
            if (wasRoomCreationOpened(recoveredRoomId)) next = null;
          } else if (
            query.status.kind === "closed" ||
            query.status.acceptance === "expired"
          ) {
            next = null;
          }
        }
        if (next?.roomId) {
          recoveredDestination = await returnToRoom(next.roomId);
          if (!(await selected())) return;
          if (
            recoveredDestination.kind === "unavailable_room" ||
            (recoveredDestination.kind === "ready" &&
              recoveredDestination.href.startsWith("/completed-rooms/"))
          ) {
            next = null;
            recoveredDestination = undefined;
          }
        }
        if (!next) {
          const issued = await issueRoomCreation(principal);
          if (!sameActor()) return;
          if (!issued.ok) {
            setMessage(RETRY_MESSAGE);
            return;
          }
          const candidate: RoomCreationIntent = {
            ...issued.issued,
            expectedPrincipal: principal,
            name: name.trim(),
            state: "prepared",
            generation: crypto.randomUUID(),
          };
          next = await persist(
            () => saveRoomCreationIntent(principal, candidate, activeRequestId),
            candidate,
          );
          if (!sameActor()) return;
          setIntent(next);
          // 保存中に選択が変わった場合は、次の試行で勝者の現在状態を確認する。
          if (next.requestId !== candidate.requestId) {
            setMessage(RETRY_MESSAGE);
            return;
          }
          attempted.current = next.requestId;
        }
        if (!(await selected())) return;
        let roomId = next.roomId;
        // いま作ったルームは開始待ちだと分かっているので、戻り先を問い合わせ直さない。
        let createdNow = false;
        let entryAdmission: string | undefined;
        let departure:
          | { operationId?: string; exitedRoomNames?: string[] }
          | undefined;
        if (!roomId) {
          if (next.state === "conflict") {
            setMessage(RETRY_MESSAGE);
            return;
          }
          const prepared = next;
          next = await persist(
            () => markRoomCreationSubmitted(principal, prepared),
            { ...next, state: "submitted" },
          );
          if (!(await selected())) return;
          setIntent(next);
          attempted.current = next.requestId;
          const result = next.roomId
            ? { ok: true as const, roomId: next.roomId }
            : await createConnecting({
                expectedPrincipal: principal,
                requestId: next.requestId,
                name: next.name,
              });
          if (result.ok) {
            createdNow = !next.roomId;
            connectedRoomId = result.roomId;
            departure = result;
            roomId = result.roomId;
            entryAdmission =
              "entryToken" in result ? result.entryToken : undefined;
            // 応答が遅くても本人の控えだけに成功結果を残す。UI反映は選択確認後。
            const submitted = next;
            next = await persist(
              () => saveRoomCreationResult(principal, submitted, result.roomId),
              { ...next, state: "known", roomId, name: "", unopened: true },
            );
          } else {
            if (!(await selected())) return;
            if (
              result.failedOperation ||
              result.pendingOperation ||
              result.confirmation
            ) {
              setSwitching(
                result.failedOperation ??
                  result.pendingOperation ??
                  result.confirmation,
              );
              return;
            }
            if (result.reason === "reauth_required") {
              setReauthentication({
                kind: "create",
                input: {
                  expectedPrincipal: principal,
                  requestId: next.requestId,
                  name: next.name,
                },
              });
              return;
            }
            if (
              result.reason === "expired" ||
              result.reason === "closed" ||
              result.reason === "input_conflict"
            ) {
              const state =
                result.reason === "input_conflict" ? "conflict" : result.reason;
              const failed = next;
              next = await persist(
                () => updateRoomCreationIntent(principal, failed, { state }),
                { ...next, state },
              );
              setIntent(next);
            }
            setMessage(RETRY_MESSAGE);
            return;
          }
        }
        if (!(await selected())) return;
        setIntent(next);
        rememberLastRoom(principal, roomId);
        const destination =
          entryAdmission || createdNow
            ? {
                kind: "ready" as const,
                href: `/rooms/${roomId}/start`,
                entryToken: entryAdmission,
              }
            : (recoveredDestination ?? (await returnToRoom(roomId)));
        if (!(await selected())) return;
        if (destination.kind === "reauth_required") {
          setReauthentication({ kind: "return", roomId });
          return;
        }
        if (destination.kind !== "ready") {
          // 退出・除外・終了・完了済みの前回分は次の試行へ持ち越さない。
          if (destination.kind === "unavailable_room") {
            const unavailable = next;
            next = await persist(
              () =>
                updateRoomCreationIntent(principal, unavailable, {
                  state: "closed",
                }),
              { ...next, state: "closed" },
            );
            setIntent(next);
          }
          setMessage(RETRY_MESSAGE);
          return;
        }
        const href = await entryDestination(
          destination.href,
          roomId,
          destination.entryToken,
        );
        if (!(await selected())) return;
        // 選んだ流れの見本は、作った部屋の開始待ちで本人のタブが当てる。
        if (recipeId) savePendingRoomRecipe(roomId, recipeId);
        setNavigating(true);
        lifecycleNotify.rememberDeparture(
          roomId,
          departure?.operationId,
          departure?.exitedRoomNames,
        );
        router.push(href);
        moved = true;
        connectedRoomId = undefined;
        navigationTimer.current = setTimeout(() => {
          if (!sameActor()) return;
          setNavigating(false);
          setOpening(false);
          setMessage(RETRY_MESSAGE);
        }, 15_000);
        notifyRoomCreations(false);
      } catch {
        if ((await selected()) || (!next && sameActor())) {
          setNavigating(false);
          setMessage(RETRY_MESSAGE);
        }
      } finally {
        if (connectedRoomId)
          discardEarlyRoomSockets(roomWebSocketUrl(connectedRoomId));
        submitting.current = false;
        if (!moved && sameActor()) setOpening(false);
      }
    });
  }
  return {
    switching,
    onSwitchReady: async (roomId) => {
      const principal = currentUserId;
      const turn = generation.current;
      const current = () =>
        actor.current === principal && generation.current === turn;
      const target =
        switching && (!("kind" in switching) || switching.kind === "pending")
          ? switching.target
          : undefined;
      if (
        !principal ||
        !current() ||
        !intent ||
        target?.kind !== "create" ||
        target.input.requestId !== intent.requestId ||
        target.input.expectedPrincipal !== principal
      )
        return;
      if (chosenRecipe.current)
        savePendingRoomRecipe(roomId, chosenRecipe.current);
      const receipt = {
        ...intent,
        state: "known" as const,
        roomId,
        name: "",
        unopened: true,
      };
      try {
        const selected =
          !storageAvailable.current ||
          (await isRoomCreationSelected(
            principal,
            intent.requestId,
            intent.generation,
          ));
        if (!selected || !current()) return;
        const saved = storageAvailable.current
          ? await saveRoomCreationResult(principal, intent, roomId)
          : receipt;
        if (current()) setIntent(saved);
        notifyRoomCreations(false);
      } catch {
        if (current()) setIntent(receipt);
      }
    },
    reauthentication,
    onCancelReauthentication: () => setReauthentication(undefined),
    opening,
    pending: pending || navigating || loadedPrincipal !== currentUserId,
    onSubmit: handleSubmit,
    intentName: submittedName,
    message: loadedPrincipal === currentUserId ? message : undefined,
  };
}
