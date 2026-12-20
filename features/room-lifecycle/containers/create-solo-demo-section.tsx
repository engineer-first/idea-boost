"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { DEMO_THEMES } from "@/contracts/demo-room";
import { prepareGuestIdentity } from "@/features/auth";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  peekSoloDemoRequest,
  requestSoloDemo,
  takeSoloDemoRequest,
} from "@/lib/room-client/solo-demo";
import {
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { useRoomCreation } from "../logic/use-room-creation";
import { DemoThemePicker } from "../molecules/demo-theme-picker";
import { ParticipationSwitch } from "./participation-switch";
import { RoomReauthentication } from "./room-reauthentication";

// 本人が決まらないまま（Cookie を保存できないブラウザなど）待たせ続けず、選び直せる画面へ戻すまでの間。
const GUEST_LIMIT_MS = 10_000;

// 1 人で見るデモの入口。「1人でデモを見る」を押して来た人は、名前もテーマも聞かずに始める。
// ログインしていない人はゲストにする（名前は見せる相手がいないので聞かない。後から変えられる）。
export function CreateSoloDemoSection({
  currentUserId,
  heading,
}: {
  currentUserId?: string;
  /** テーマを選ぶ画面（合図なしで開いた・始められなかった）の見出し。 */
  heading?: ReactNode;
}) {
  const t = useTranslations("app.demoRoom");
  const router = useRouter();
  const controls = useRoomCreation(currentUserId);
  // checking：タブの合図を読む前。選ぶ画面を一瞬見せないよう、始めている間と同じ表示にする。
  const [stage, setStage] = useState<"checking" | "starting" | "picking">(
    "checking",
  );
  const [attempt, setAttempt] = useState(0);
  const [guestFailure, setGuestFailure] = useState<string>();
  const preparing = useRef(false);
  const { pending, onSubmit } = controls;
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;

  const fail = (message: string) => {
    preparing.current = false;
    takeSoloDemoRequest();
    setGuestFailure(message);
    setStage("picking");
  };
  const failRef = useRef(fail);
  failRef.current = fail;
  const prepareGuestRef = useRef(() => {});
  prepareGuestRef.current = () => {
    if (preparing.current) return;
    preparing.current = true;
    setGuestFailure(undefined);
    void prepareGuestIdentity({ name: t("guestName") })
      .then((result) => {
        // 作るのはサーバーから本人が届いてから。本人が決まると共通ヘッダーが付き、この画面は作り直される。
        if (result.ok) router.refresh();
        else fail(result.error);
      })
      .catch(() => fail(t("failed")));
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt は、選び直したときにもう一度進めるため。
  useEffect(() => {
    const theme = peekSoloDemoRequest();
    if (theme === null) {
      // 合図なしで開いたときと、作成が画面を移らずに終わったときは、選ぶ画面にする。
      setStage((current) =>
        current === "checking" || !pending ? "picking" : current,
      );
      return;
    }
    setStage("starting");
    if (!currentUserId) {
      prepareGuestRef.current();
      return;
    }
    // 作成の準備（前の控えの読み込み）が済むまで待つ。
    if (pending) return;
    takeSoloDemoRequest();
    void captureAnalyticsEvent("room_create_submitted", { start: "demo" });
    onSubmitRef.current(DEMO_THEMES[theme].roomName, {
      kind: "demo",
      theme,
      solo: true,
    });
  }, [currentUserId, pending, attempt]);

  const waitsForGuest = stage === "starting" && !currentUserId;
  const failedMessage = t("failed");
  useEffect(() => {
    if (!waitsForGuest) return;
    const timer = setTimeout(
      () => failRef.current(failedMessage),
      GUEST_LIMIT_MS,
    );
    return () => clearTimeout(timer);
  }, [waitsForGuest, failedMessage]);

  const message = guestFailure ?? controls.message;
  const showsPicker = stage === "picking" || message !== undefined;
  return (
    <>
      {showsPicker ? (
        <>
          {heading}
          <DemoThemePicker
            pending={pending || (stage === "starting" && !message)}
            message={message}
            onPick={(theme) => {
              requestSoloDemo(theme);
              setAttempt((count) => count + 1);
            }}
          />
        </>
      ) : (
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-base text-muted-foreground"
        >
          <Loader2
            aria-hidden="true"
            className="size-5 animate-spin motion-reduce:animate-none"
          />
          {t("starting")}
        </p>
      )}
      {controls.switching && currentUserId && (
        <ParticipationSwitch
          key={participationSwitchKey(controls.switching)}
          currentUserId={currentUserId}
          {...participationSwitchProps(controls.switching)}
          onReady={controls.onSwitchReady}
        />
      )}
      {controls.reauthentication && (
        <RoomReauthentication
          operation={controls.reauthentication}
          onBack={controls.onCancelReauthentication}
        />
      )}
    </>
  );
}
