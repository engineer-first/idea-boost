"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useToasterPosition } from "@/components/ui/sonner";
import type { DemoThemeId } from "@/contracts/demo-theme-id";
import type { SetDisplayNameInput } from "@/contracts/display-name";
import { defaultFlowSteps, type FlowSteps } from "@/contracts/flow-steps";
import { isLobby, type RoomPhase } from "@/contracts/phase";
import type { RecipeConsultCard } from "@/contracts/recipe-consult";
import type { ServerMessage } from "@/contracts/room-protocol";
import { getRoomRecipe } from "@/contracts/room-recipes";
import type { RoomRecipeId } from "@/contracts/room-start-choice";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StartPhase } from "@/contracts/start-phase";
import { useAiConnect, useAiConnectRefreshOn } from "@/features/ai-connect";
import type { DisplayNameResult } from "@/features/auth";
// スタート画面（ロビー）のコンテナ。関心ごとの hook を束ねて view に渡す。
//   - WebSocket 接続と切断時の遷移: use-room-connection
//   - members / phase の適用と入退出通知: use-room-state
// このファイルに残るのは start_phase 送信と
// 「phase が lobby を離れたらボードへ遷移する」というロビー固有の配線だけ。
// ノートは扱わない。
import {
  bindRoomEntryContinuation,
  RoomAdmissionContext,
  RoomArrivalContext,
} from "@/features/auth";
import {
  getRoomEntryTabId,
  rememberPendingRoomEntry,
} from "@/lib/room-client/entry-tab-storage";
import {
  openRoomSocketEarly,
  type RoomSocketFactory,
} from "@/lib/room-client/room-client";
import { roomWebSocketUrl } from "@/lib/room-client/ws-url";
import {
  flowStepsAfterStartPhaseChange,
  isPresetOrder,
  skippedStepsOf,
} from "../logic/flow-step-order";
import {
  applyRoomRecipe,
  findCurrentRoomRecipe,
  roomRecipeSetupOf,
} from "../logic/room-recipe";
import type { Member } from "../logic/room-reducer";
import { applyRoomSetup } from "../logic/room-setup";
import { useBoardFeatures } from "../logic/use-board-features";
import { useBoardMode } from "../logic/use-board-mode";
import { useCharacterIntroduction } from "../logic/use-character-introduction";
import { useDemoAnalyticsMark } from "../logic/use-demo-analytics-mark";
import { useFlowSteps } from "../logic/use-flow-steps";
import { useIdeaMapSettings } from "../logic/use-idea-map-settings";
import { useLeaveRoom } from "../logic/use-leave-room";
import { useMemberRemoval } from "../logic/use-member-removal";
import { useNoteStyle } from "../logic/use-note-style";
import { useRecipeConsult } from "../logic/use-recipe-consult";
import { useRoomAvatar } from "../logic/use-room-avatar";
import { useRoomConnection } from "../logic/use-room-connection";
import { useRoomDisplayName } from "../logic/use-room-display-name";
import { useRoomName } from "../logic/use-room-name";
import { useRoomRecipe } from "../logic/use-room-recipe";
import { useRoomState } from "../logic/use-room-state";
import {
  type SkippedStepsControls,
  useSkippedSteps,
} from "../logic/use-skipped-steps";
import { useSoloDemo } from "../logic/use-solo-demo";
import { useStartPhase } from "../logic/use-start-phase";
import { useStepMinutes } from "../logic/use-step-minutes";
import { SoloDemoStarting } from "../molecules/solo-demo-starting";
import { RoomLobbyView } from "../templates/room-lobby-view";

// 1 人で見るデモで、盤面へ移れないときに開始待ちへ戻すまでの間。
const SOLO_DEMO_START_LIMIT_MS = 10_000;

export type RoomLobbyProps = {
  roomId: string;
  // 呼び出し元が指定したボードへの遷移先。未指定なら通常のルームURL。
  boardHref?: string;
  entryAdmission?: string;
  // 盤面へ控えなしで入れる残り時間（開いた時点から）と、その期限（サーバーの時刻）。
  // この間は控えの結び付けを省いて移る。端末の時計が遅れていても、古い画面を開き直しても
  // 長く見積もらないよう、早いほうで切る。外れても、盤面のページがセッションを確かめ直す。
  freshEntryForMs?: number;
  freshEntryUntil?: number;
  inviteCode: string;
  inviteUrl: string;
  currentUserId: string;
  initialPhase: RoomPhase;
  initialMembers: Member[];
  // テストからフェイク WebSocket を注入するための口。本番では未指定。
  webSocketFactory?: RoomSocketFactory;
  saveDisplayNameAction?: (
    input: SetDisplayNameInput,
  ) => Promise<DisplayNameResult>;
};

export function RoomLobby({
  roomId,
  boardHref,
  entryAdmission,
  freshEntryForMs = 0,
  freshEntryUntil = Number.POSITIVE_INFINITY,
  inviteCode,
  inviteUrl,
  currentUserId,
  initialPhase,
  initialMembers,
  webSocketFactory,
  saveDisplayNameAction,
}: RoomLobbyProps) {
  const router = useRouter();
  const notifications = useTranslations("app.notifications");
  const locale = useLocale();
  const inheritedAdmission = useContext(RoomAdmissionContext);
  // 前のルームから抜けて入ったときの案内。失敗が無いときに上の欄へ出す。
  const arrival = useContext(RoomArrivalContext);
  const arrivalRef = useRef(arrival);
  arrivalRef.current = arrival;
  const admission = entryAdmission ?? inheritedAdmission;
  const [freshEntryDeadline] = useState(() =>
    Math.min(Date.now() + freshEntryForMs, freshEntryUntil),
  );
  const boardEntryRequest = useRef<{
    admission: string;
    request: Promise<string | null>;
  } | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [lobbyFailure, setLobbyFailure] = useState<string | null>(null);
  // 待ちを過ぎて失敗と伝えた変更が後から通ったら、その失敗の帯だけ下ろす。
  const withdrawLobbyFailure = useCallback(
    (message: string) =>
      setLobbyFailure((current) => (current === message ? null : current)),
    [],
  );
  // 失敗が出たら前のルームの案内は片付ける（失敗を閉じた後に古い案内を出し直さない）。
  useEffect(() => {
    if (lobbyFailure) arrivalRef.current?.onDismiss();
  }, [lobbyFailure]);
  const roomState = useRoomState({ initialMembers, initialPhase });
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearStartTimeout = useCallback(() => {
    if (startTimeoutRef.current !== null) {
      clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearStartTimeout();
    };
  }, [clearStartTimeout]);

  // 退出できなかった理由は、退出の確認ダイアログの中に出す。
  const [leaveFailure, setLeaveFailure] = useState<string | null>(null);
  const { isLeaving, isLeavingRef, leave } = useLeaveRoom({
    roomId,
    onFailure: setLeaveFailure,
  });
  const leaveFailureNotice = useMemo(
    () =>
      leaveFailure
        ? { message: leaveFailure, onDismiss: () => setLeaveFailure(null) }
        : null,
    [leaveFailure],
  );
  const leaveAgain = useCallback(() => {
    setLeaveFailure(null);
    leave();
  }, [leave]);
  // onMessage にはホイスティングされる関数宣言（下記）を渡す。
  const { connectionStatus, send } = useRoomConnection({
    roomId,
    currentUserId,
    onMessage: handleServerMessage,
    webSocketFactory,
    isLeavingRef,
  });
  const avatarChange = useRoomAvatar({
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
  });
  const roomName = useRoomName({
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving,
    send,
  });
  const stepMinutes = useStepMinutes({
    stepMinutes: roomState.stepMinutes,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const ideaMapSettings = useIdeaMapSettings({
    ideaMapSettings: roomState.ideaMapSettings,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const skippedSteps = useSkippedSteps({
    skippedSteps: roomState.skippedSteps,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const flowSteps = useFlowSteps({
    flowSteps: roomState.flowSteps,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const boardMode = useBoardMode({
    boardMode: roomState.boardMode,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const startPhase = useStartPhase({
    startPhase: roomState.startPhase,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  // 並びは、外したステップ・始めるフェーズ・並べ替えの 3 つの送り先で変わる。返事を待つ間は、
  // 最後に送った変更から並びを作り、古い並びで表示したり次の操作を送ったりしない。
  const [lastFlowChange, setLastFlowChange] = useState<
    "skipped" | "arranged" | null
  >(null);
  const skipPending = skippedSteps.skippedSteps !== roomState.skippedSteps;
  const startPhasePending = startPhase.startPhase !== roomState.startPhase;
  const arrangePending = flowSteps.flowSteps !== roomState.flowSteps;
  const shownFlowSteps =
    flowSteps.flowSteps !== null &&
    (startPhasePending || skipPending) &&
    (!arrangePending || lastFlowChange === "skipped")
      ? defaultFlowSteps(skippedSteps.skippedSteps, startPhase.startPhase)
      : flowSteps.flowSteps;
  // 並べ替えたルーム（ADR 0045）。見本を当てるときは外すステップを送り直し、見本の順にする。
  const roomArranged =
    !!flowSteps.flowSteps &&
    !isPresetOrder(flowSteps.flowSteps, startPhase.startPhase);
  // 外したステップと並びは、どの入口（一覧・流れの見本・AI 相談・組み立てた流れ）から送っても
  // 最後に送った側を覚え、返事を待つ間の一覧をその側で見せる。
  const replaceSkips = (next: SkippedSteps) => {
    setLastFlowChange("skipped");
    skippedSteps.replace(next);
  };
  const arrangeSteps = (next: FlowSteps) => {
    setLastFlowChange("arranged");
    flowSteps.arrange(next);
  };
  const skipControls: SkippedStepsControls = {
    ...skippedSteps,
    replace: replaceSkips,
    toggle: (key) => {
      setLastFlowChange("skipped");
      skippedSteps.toggle(key);
    },
  };
  const boardFeatures = useBoardFeatures({
    features: roomState.boardFeatures,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const noteStyle = useNoteStyle({
    noteStyle: roomState.noteStyle,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
    onFailure: setLobbyFailure,
    onRecovered: withdrawLobbyFailure,
  });
  const changeBoardMode = boardMode.change;
  const chooseFreeBoard = useCallback(
    () => changeBoardMode("free"),
    [changeBoardMode],
  );
  // 始めるフェーズを送ると RoomDO は並べ替えをやめるので、外したステップと同じ側として覚える。
  const sendStartPhase = startPhase.change;
  const changeStartPhase = useCallback(
    (next: StartPhase) => {
      setLastFlowChange("skipped");
      sendStartPhase(next);
    },
    [sendStartPhase],
  );
  const chooseIdeasOnly = useCallback(
    () => changeStartPhase(3),
    [changeStartPhase],
  );
  const chooseDemo = useCallback(
    (theme: DemoThemeId) => {
      send({ type: "demo:setup", theme });
    },
    [send],
  );
  useDemoAnalyticsMark(roomState.demo);
  const soloDemo = useSoloDemo(roomId);
  const recipeWaiting = useRoomRecipe({
    roomId,
    loaded: roomName.loaded,
    ready:
      !skippedSteps.disabled && !stepMinutes.disabled && !boardMode.disabled,
    ideasOnlyReady: !startPhase.disabled,
    customReady:
      !startPhase.disabled &&
      !boardFeatures.disabled &&
      !noteStyle.disabled &&
      !ideaMapSettings.disabled,
    applyCustomSetup: (setup) =>
      applyRoomSetup(setup, {
        boardMode: { value: boardMode.boardMode, change: boardMode.change },
        startPhase: { value: startPhase.startPhase, change: changeStartPhase },
        ideaMapSettings: {
          value: ideaMapSettings.ideaMapSettings,
          change: ideaMapSettings.change,
        },
        boardFeatures: {
          value: boardFeatures.features,
          change: boardFeatures.change,
        },
        noteStyle: { value: noteStyle.noteStyle, change: noteStyle.change },
        skippedSteps: skippedSteps.skippedSteps,
        stepMinutes: stepMinutes.stepMinutes,
        replaceSkippedSteps: replaceSkips,
        changeStepMinutes: stepMinutes.change,
        flowSteps: { value: flowSteps.flowSteps, arrange: arrangeSteps },
      }),
    chooseFreeBoard,
    chooseIdeasOnly,
    chooseDemo,
    skippedSteps: skippedSteps.skippedSteps,
    stepMinutes: stepMinutes.stepMinutes,
    replaceSkippedSteps: replaceSkips,
    changeStepMinutes: stepMinutes.change,
    flowSteps: { value: flowSteps.flowSteps, arrange: arrangeSteps },
  });
  const recipeConsult = useRecipeConsult({
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving || !isLobby(roomState.phase),
    send,
  });
  // 相談で選んだ見本を、作るときに選んだ見本と同じく開始待ちの設定として送る。
  // 軸の名前が付いたカードは 2 軸の名前も変える（背景はそのまま）。
  const applyConsultedRecipe = (
    recipeId: RoomRecipeId,
    axisLabels: RecipeConsultCard["axisLabels"],
  ) => {
    if (skippedSteps.disabled || stepMinutes.disabled) return;
    // 問いのグループ化を持つ見本は、それを足した並びも送る（今の始めるフェーズの並びにする）。
    applyRoomRecipe(
      roomRecipeSetupOf(getRoomRecipe(recipeId), startPhase.startPhase),
      {
        skippedSteps: skippedSteps.skippedSteps,
        arranged: roomArranged,
        stepMinutes: stepMinutes.stepMinutes,
        replaceSkippedSteps: replaceSkips,
        changeStepMinutes: stepMinutes.change,
        flowSteps: { value: flowSteps.flowSteps, arrange: arrangeSteps },
      },
    );
    if (axisLabels && !ideaMapSettings.disabled)
      ideaMapSettings.change({
        ...ideaMapSettings.ideaMapSettings,
        axisLabels,
      });
  };
  const displayName = useRoomDisplayName({
    roomId,
    save: saveDisplayNameAction,
    currentUserId,
    members: roomState.members,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving,
    send,
  });
  const memberRemoval = useMemberRemoval({
    currentUserId,
    connected: connectionStatus === "open",
    blocked: isStarting || isLeaving,
    members: roomState.members,
    aiSeats: roomState.aiSeats,
    send,
  });
  // 既にボード工程ならボードへ直行（SSR でも redirect しているが、state 初期値が
  // 古い場合のリカバリとしても機能する）。
  useEffect(() => {
    let active = true;
    if (!isLobby(roomState.phase)) {
      const href = boardHref ?? `/rooms/${roomId}`;
      // 盤面の画面が引き継ぐ接続を、画面の移動と描画を待たずに張り始める。
      openRoomSocketEarly(roomWebSocketUrl(roomId), webSocketFactory);
      if (!admission || Date.now() < freshEntryDeadline) {
        router.replace(href);
        return;
      }
      const continuationAdmission = admission;
      if (boardEntryRequest.current?.admission !== continuationAdmission) {
        boardEntryRequest.current = {
          admission: continuationAdmission,
          request: bindRoomEntryContinuation(
            continuationAdmission,
            roomId,
            getRoomEntryTabId(),
          ),
        };
      }
      void boardEntryRequest.current.request
        .then((token) => {
          if (!active) return;
          if (token) {
            rememberPendingRoomEntry(token);
            router.replace(
              `${href}${href.includes("?") ? "&" : "?"}entry=${encodeURIComponent(token)}`,
            );
          } else {
            router.replace(href);
          }
        })
        .catch(() => {
          if (active) {
            router.replace(href);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [
    roomState.phase,
    roomId,
    boardHref,
    admission,
    freshEntryDeadline,
    router,
    webSocketFactory,
  ]);

  function handleServerMessage(message: ServerMessage) {
    if (avatarChange.applyMessage(message)) return;
    if (roomName.applyMessage(message)) return;
    if (displayName.applyMessage(message)) return;
    if (memberRemoval.applyMessage(message)) return;
    if (stepMinutes.applyMessage(message)) return;
    if (ideaMapSettings.applyMessage(message)) return;
    if (skippedSteps.applyMessage(message)) return;
    if (flowSteps.applyMessage(message)) return;
    if (boardMode.applyMessage(message)) return;
    if (startPhase.applyMessage(message)) return;
    if (boardFeatures.applyMessage(message)) return;
    if (noteStyle.applyMessage(message)) return;
    if (recipeConsult.applyMessage(message)) return;
    if (message.type === "snapshot" || message.type === "phase:updated") {
      // 状態が届き直したら、前の失敗はもう当てはまらないので帯を消す。
      setLobbyFailure(null);
      if (
        (message.type === "phase:updated" || message.type === "snapshot") &&
        !isLobby(message.phase)
      ) {
        clearStartTimeout();
        setIsStarting(true);
      }
    }
    if (message.type === "error") {
      console.error(`ルーム操作エラー (${message.code}): ${message.message}`);
      if (message.code === "forbidden" || message.kind === "failure") {
        // 断られた・保存できなかった start_phase は「開始中」を解除し、押し直せるようにする。
        clearStartTimeout();
        setIsStarting(false);
      }
      // 本人が直す必要のある失敗だけ、閉じるまで出す。行き違いの断りは出さない。
      if (message.kind === "failure")
        setLobbyFailure(
          locale === "en"
            ? notifications("roomOperationFailed")
            : message.message,
        );
      return;
    }
    roomState.applyMessage(message);
  }

  const handleStart = useCallback(() => {
    if (isStarting || connectionStatus !== "open" || memberRemoval.isPending())
      return;
    setIsStarting(true);
    const sent = send({
      type: "start_phase",
    });
    if (!sent) {
      setIsStarting(false);
      return;
    }
    // 成功時は phase:updated → router.replace で /rooms/[id] へ遷移。
    // 失敗時（forbidden / 接続断）は上記の error ハンドラで isStarting を解除。
    // 万一何も起きない場合は 5 秒でタイムアウトさせて再操作可能にする。
    clearStartTimeout();
    startTimeoutRef.current = setTimeout(() => {
      startTimeoutRef.current = null;
      setIsStarting(false);
    }, 5000);
  }, [
    isStarting,
    connectionStatus,
    send,
    clearStartTimeout,
    memberRemoval.isPending,
  ]);

  // 1 人で見るデモは、招待する相手がいないので開始待ちを見せずに始める。
  // 始められないまま時間が過ぎたら、ふつうの開始待ちに戻して自分で押せるようにする。
  const [soloStartFailed, setSoloStartFailed] = useState(false);
  const soloStartSent = useRef(false);
  const soloDemoReady =
    soloDemo && !!roomState.demo?.isFacilitator && connectionStatus === "open";
  useEffect(() => {
    if (!soloDemoReady || soloStartSent.current) return;
    soloStartSent.current = true;
    handleStart();
  }, [soloDemoReady, handleStart]);
  useEffect(() => {
    if (!soloDemo) return;
    const timer = setTimeout(
      () => setSoloStartFailed(true),
      SOLO_DEMO_START_LIMIT_MS,
    );
    return () => clearTimeout(timer);
  }, [soloDemo]);

  // 右下の「スタート」「退出する」を通知で隠さないよう、開始待ちの画面にいる間は上中央に出す。
  // 入室確認の背景に描く同じ画面（押せる操作が無い）では替えない。
  useToasterPosition("top-center");
  // 自分の AI を入れる空き席。AI をつなげない画面（入口の無いログイン状態）では出さない。
  const aiConnect = useAiConnect();
  // 自分の AI がルームに入った・外れたら、開いている「自分の AI をつなぐ」の表示を今に合わせる（盤面と同じ）。
  useAiConnectRefreshOn(
    roomState.aiSeats.map(({ seatId }) => seatId).join(","),
  );
  const introduceCharacter = useCharacterIntroduction();

  if (soloDemo && !soloStartFailed && !lobbyFailure)
    return <SoloDemoStarting />;

  return (
    <RoomLobbyView
      demo={roomState.demo}
      aiSeats={roomState.aiSeats}
      onInviteAi={aiConnect ? () => aiConnect.open("lobby") : undefined}
      introduceCharacter={introduceCharacter}
      failureNotice={
        lobbyFailure
          ? { message: lobbyFailure, onDismiss: () => setLobbyFailure(null) }
          : arrival
            ? { ...arrival, tone: "info" }
            : null
      }
      loginReturnHref={`/rooms/${roomId}`}
      avatarChange={avatarChange}
      connectedUserIds={
        roomState.progress.progressRevision > 0
          ? roomState.progress.connectedUserIds
          : undefined
      }
      displayName={displayName}
      roomName={roomName}
      // 状態が届き、作るときに選んだ進み方を当てるまでは、どの進み方とも決まっていない。
      settingsLoaded={roomName.loaded && !recipeWaiting}
      stepMinutes={stepMinutes}
      ideaMapSettings={ideaMapSettings}
      skippedSteps={skipControls}
      flowSteps={{
        flowSteps: shownFlowSteps,
        disabled: flowSteps.disabled,
        // プリセットの順に戻った並びは、外したステップとして送る。RoomDO は並べ替えをやめ、
        // 今と同じ並びとして読む（ADR 0045）。
        arrange: (steps) => {
          if (isPresetOrder(steps, startPhase.startPhase)) {
            replaceSkips(
              skippedStepsOf(
                steps,
                startPhase.startPhase,
                skippedSteps.skippedSteps,
              ),
            );
            return;
          }
          arrangeSteps(steps);
        },
      }}
      boardMode={boardMode}
      startPhase={{
        ...startPhase,
        // 始めるフェーズを送ると RoomDO は並べ替えをやめる。課題のグループ化を外していない流れは、
        // 続けて問いのグループ化を持つ並びを送る（並びを配らない旧サーバーには送らない）。
        // 並べ替えたルーム（問いのグループ化を持つ見本も）で外したステップは、並びとして送っていて
        // 外したステップには入っていない。RoomDO は外したステップから並びを作り直すので、今の並びから
        // 外したステップを取り直し、違えば始めるフェーズの後に送る。
        change: (next) => {
          const skipped = roomArranged
            ? skippedStepsOf(
                shownFlowSteps ?? [],
                startPhase.startPhase,
                skippedSteps.skippedSteps,
              )
            : skippedSteps.skippedSteps;
          changeStartPhase(next);
          const sameSkips =
            skipped.length === skippedSteps.skippedSteps.length &&
            skipped.every((key) => skippedSteps.skippedSteps.includes(key));
          if (!sameSkips) replaceSkips(skipped);
          const steps = flowStepsAfterStartPhaseChange(skipped, next);
          if (steps && flowSteps.flowSteps) arrangeSteps(steps);
        },
      }}
      noteStyle={noteStyle}
      recipeConsult={{
        ...recipeConsult,
        apply: applyConsultedRecipe,
        applyDisabled: skippedSteps.disabled || stepMinutes.disabled,
        // 並びが見本と同じルームだけ、その見本と同じ流れ（問いのグループ化の有無も見る）。
        currentRecipeId: findCurrentRoomRecipe(
          skippedSteps.skippedSteps,
          stepMinutes.stepMinutes,
          shownFlowSteps,
          startPhase.startPhase,
        ),
      }}
      memberRemoval={memberRemoval}
      members={roomState.members}
      currentUserId={currentUserId}
      phase={roomState.phase}
      inviteCode={inviteCode}
      inviteUrl={inviteUrl}
      connectionStatus={connectionStatus}
      isStarting={isStarting}
      onStart={handleStart}
      onLeave={leaveAgain}
      leaveFailure={leaveFailureNotice}
      isLeaving={isLeaving}
    />
  );
}
