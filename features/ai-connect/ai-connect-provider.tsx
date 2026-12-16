"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AiConnectionsResponse,
  AiConnectionsResponseSchema,
} from "@/contracts/ai-connections";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  AiConnectDialog,
  type AiConnectDialogState,
} from "./ai-connect-dialog";

/** どの画面の入口から開いたか（計測の値）。lobby は開始待ちの空き席。return はログインから戻って開き直した。 */
export type AiConnectEntry =
  "home" | "lobby" | "board" | "free-board" | "outcome" | "page" | "return";

/**
 * 続きのキャンバスにいる間、「自分の AI をつなぐ」に待ち受けを始める 1 行を出す（ADR 0057）。
 * roomId は元の成果の ID。null や画面を離れたら出さない。
 */
export function useAiConnectListenRoom(roomId: string | null): void {
  const setListenRoomId = useContext(AiConnectContext)?.setListenRoomId;
  useEffect(() => {
    if (!setListenRoomId) return;
    setListenRoomId(roomId);
    return () => setListenRoomId(null);
  }, [roomId, setListenRoomId]);
}

/**
 * ルームの AI の席（seatId を並べた文字列など）が変わったら、開いているダイアログのつながりを読み直す。
 * つないだ AI がルームに入った・外れたのに、ダイアログが前の表示のままにならないようにする。
 */
export function useAiConnectRefreshOn(key: string): void {
  const refresh = useContext(AiConnectContext)?.refresh;
  const previous = useRef(key);
  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    refresh?.();
  }, [key, refresh]);
}

/** ログインから戻ったときに、ダイアログを開き直す印。 */
export const AI_CONNECT_RETURN_PARAM = "ai_connect";
const ENDPOINT = "/api/me/ai-connections";

type AiConnectContextValue = {
  open: (from: AiConnectEntry) => void;
  /** 待ち受けを始める 1 行に入れる成果の ID。続きのキャンバスにいる間だけ置く。 */
  setListenRoomId: (roomId: string | null) => void;
  /** 開いていれば、つながりを読み直す。 */
  refresh: () => void;
};
const AiConnectContext = createContext<AiConnectContextValue | null>(null);

/** 入口のボタンが使う。提供元の無い画面（ログイン前・テスト）では null。 */
export function useAiConnect(): AiConnectContextValue | null {
  return useContext(AiConnectContext);
}

/** ログインから戻る先。今の画面に印を付ける。 */
export function aiConnectReturnPath(location: {
  pathname: string;
  search: string;
}): string {
  const params = new URLSearchParams(location.search);
  params.set(AI_CONNECT_RETURN_PARAM, "1");
  return `${location.pathname}?${params}`;
}

export type AiConnectProviderProps = {
  children: ReactNode;
  /** ゲストが Google でログインする。戻り先（今の画面）を受け取る。 */
  signIn?: (next: string) => Promise<void>;
  /** テストと stories で差し替える。 */
  fetchConnections?: (signal: AbortSignal) => Promise<AiConnectionsResponse>;
  /** 画面を開いたときの本人。外すときに、別の本人に切り替わったタブからでないことを確かめる。 */
  principal?: string;
  /** つないだ AI をすべて外す。テストと stories で差し替える。 */
  disconnectConnections?: (principal: string | undefined) => Promise<void>;
};

async function defaultFetch(signal: AbortSignal) {
  const response = await fetch(ENDPOINT, { cache: "no-store", signal });
  if (!response.ok) throw new Error(String(response.status));
  return AiConnectionsResponseSchema.parse(await response.json());
}

async function defaultDisconnect(principal: string | undefined) {
  const response = await fetch(ENDPOINT, {
    method: "DELETE",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedPrincipal: principal }),
  });
  if (!response.ok) throw new Error(String(response.status));
}

/**
 * 「自分の AI をつなぐ」ダイアログを 1 つだけ持ち、どの画面の入口からも同じものを開く。
 * 開くたびにつながりを読み、ほかのアプリから戻ってきたら読み直して「つながりました」を出す。
 */
export function AiConnectProvider({
  children,
  signIn,
  fetchConnections = defaultFetch,
  principal,
  disconnectConnections = defaultDisconnect,
}: AiConnectProviderProps) {
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectFailed, setDisconnectFailed] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<AiConnectDialogState>({
    status: "loading",
  });
  const [justConnected, setJustConnected] = useState<string | null>(null);
  const [listenRoomId, setListenRoomId] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  /** 開いたボタン。DialogTrigger を使わずに開くので、閉じたらここへフォーカスを戻す。 */
  const returnFocus = useRef<HTMLElement | null>(null);
  /** 開いたときにつながっていた数。増えたら、つながったと数える。 */
  const knownCount = useRef<number | null>(null);
  const hasData = useRef(false);
  const fetcher = useRef(fetchConnections);
  fetcher.current = fetchConnections;

  /**
   * つながりを読む。full は読み込み中から、checking は前の一覧で道具の欄を出したまま
   * つながりだけ言い切らずに、quiet は出ている表示のまま読み直す。
   */
  const load = useCallback(
    async (mode: "full" | "checking" | "quiet" = "full") => {
      controller.current?.abort();
      const request = new AbortController();
      controller.current = request;
      const quiet = mode !== "full";
      if (mode === "full") setState({ status: "loading" });
      if (mode === "checking")
        setState((current) =>
          current.status === "ready" ? { ...current, checking: true } : current,
        );
      try {
        const data = await fetcher.current(request.signal);
        if (request.signal.aborted) return;
        const before = knownCount.current;
        if (before !== null && data.connections.length > before) {
          // 一覧は最後に使った順。いちばん上が、いまつないだ AI。
          setJustConnected(data.connections[0]?.name ?? null);
          void captureAnalyticsEvent("ai_connect_connected", {
            count: String(Math.min(data.connections.length, 9)),
          });
        }
        knownCount.current = data.connections.length;
        hasData.current = true;
        setState({ status: "ready", data });
      } catch {
        if (request.signal.aborted) return;
        // 読み直しの失敗は、出ている一覧を残す。まだ一度も読めていなければ、もう一度読めるようにする。
        if (!quiet) setState({ status: "error" });
        else
          setState((current) =>
            current.status === "loading" ||
            (current.status === "ready" && current.checking)
              ? { status: "error" }
              : current,
          );
      }
    },
    [],
  );

  const open = useCallback(
    (from: AiConnectEntry) => {
      const active = document.activeElement;
      returnFocus.current =
        active instanceof HTMLElement && active !== document.body
          ? active
          : null;
      knownCount.current = null;
      setJustConnected(null);
      setDisconnectFailed(false);
      setIsOpen(true);
      void captureAnalyticsEvent("ai_connect_opened", { from });
      // 前に読めていれば道具の欄は出したまま読み直す。閉じている間につないだ・外したかもしれないので、
      // つながりは読み終わるまで言い切らない。
      void load(hasData.current ? "checking" : "full");
    },
    [load],
  );

  // ログインから戻ったら、開いていたダイアログを開き直し、印は URL から消す。
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(AI_CONNECT_RETURN_PARAM) !== "1") return;
    url.searchParams.delete(AI_CONNECT_RETURN_PARAM);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    open("return");
  }, [open]);

  // 開いている間に、ほかのアプリ（AI の追加画面）から戻ってきたら読み直す。
  useEffect(() => {
    if (!isOpen) return;
    const reload = () => {
      if (document.visibilityState === "visible") void load("quiet");
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [isOpen, load]);

  useEffect(() => () => controller.current?.abort(), []);

  const isOpenRef = useRef(false);
  isOpenRef.current = isOpen;
  // 開いている間にルームの AI の席が付いた・外れたら、つながりを読み直す。
  const refresh = useCallback(() => {
    if (isOpenRef.current) void load("quiet");
  }, [load]);
  const value = useMemo(
    () => ({ open, setListenRoomId, refresh }),
    [open, refresh],
  );
  const onDisconnect = useCallback(async () => {
    setDisconnecting(true);
    setDisconnectFailed(false);
    try {
      await disconnectConnections(principal);
      void captureAnalyticsEvent("ai_connect_disconnected", {});
      setJustConnected(null);
      // 外せたので、読み直しに失敗しても「つないでいない」を出す。
      setState((current) =>
        current.status === "ready"
          ? { status: "ready", data: { ...current.data, connections: [] } }
          : current,
      );
      knownCount.current = 0;
      await load("quiet");
    } catch {
      setDisconnectFailed(true);
    } finally {
      setDisconnecting(false);
    }
  }, [disconnectConnections, principal, load]);
  const onSignIn = useMemo(
    () =>
      signIn
        ? async () => {
            void captureAnalyticsEvent("ai_connect_sign_in", {});
            await signIn(aiConnectReturnPath(window.location));
          }
        : undefined,
    [signIn],
  );

  return (
    <AiConnectContext.Provider value={value}>
      {children}
      <AiConnectDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        onCloseAutoFocus={(event) => {
          const target = returnFocus.current;
          returnFocus.current = null;
          // 戻し先が画面から消えていたら、Radix の既定に任せる。
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
        state={state}
        justConnected={justConnected}
        listenRoomId={listenRoomId}
        onRetry={() => void load("full")}
        onDisconnect={
          state.status === "ready" && state.data.connections.length > 0
            ? onDisconnect
            : undefined
        }
        disconnecting={disconnecting}
        disconnectFailed={disconnectFailed}
        onSignIn={onSignIn}
        onToolAction={(tool, action) =>
          void captureAnalyticsEvent("ai_connect_tool_selected", {
            tool,
            action,
          })
        }
        onCopied={(tool, kind, place) =>
          void captureAnalyticsEvent("ai_connect_copied", {
            ...(tool ? { tool } : {}),
            kind,
            place,
          })
        }
      />
    </AiConnectContext.Provider>
  );
}
