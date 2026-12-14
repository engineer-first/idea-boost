"use client";

import { useEffect, useState } from "react";
import { Awareness } from "y-protocols/awareness";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { type NoteColor, NoteColorSchema } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { PRD_DOC_ROOM_NAME, prdDocServerUrl } from "@/lib/room-client/ws-url";

/**
 * 成果の PRD を同時に書く文書の接続。y-websocket の WebsocketProvider を包み、テストでは差し替える。
 */
export type PrdDocConnection = {
  readonly awareness: Awareness;
  onSync(listener: (synced: boolean) => void): void;
  onStatus(
    listener: (status: "connected" | "connecting" | "disconnected") => void,
  ): void;
  /** サーバーが閉じ、つなぎ直さないとき（ログインの期限・閲覧できなくなった）。 */
  onClosed(listener: (code: number) => void): void;
  destroy(): void;
};
export type ConnectPrdDoc = (doc: Y.Doc) => PrdDocConnection;

/**
 * - connecting: 最初の同期を待っている
 * - synced: 書ける
 * - offline: 切れている。打った分は手元に残り、つながると届く
 * - unreachable: しばらくたっても最初の同期が終わらない。つなぎ直しは続け、届いたら synced へ戻る
 * - closed: サーバーが閉じた。読み込み直すまで書けない
 */
export type PrdDocStatus =
  | "connecting"
  | "synced"
  | "offline"
  | "unreachable"
  | "closed";
/** 最初の同期をこれだけ待っても終わらなければ、つながらないと知らせる。 */
export const PRD_DOC_UNREACHABLE_MS = 12_000;
/**
 * いま同じ PRD を開いている・打っているほかの人。名前と色はサーバーが付けたもの。
 * 続きのキャンバスでは盤面にいる人がみな札の文書につなぐので、開いた（reading）か打っている（cursor）人だけにする。
 */
export type PrdPeer = {
  clientId: number;
  name: string;
  colorId: NoteColor | null;
};

function connectWebsocket(roomId: string): ConnectPrdDoc {
  return (doc) => {
    const provider = new WebsocketProvider(
      prdDocServerUrl(roomId),
      PRD_DOC_ROOM_NAME,
      doc,
      { awareness: new Awareness(doc) },
    );
    return {
      awareness: provider.awareness,
      onSync: (listener) => provider.on("sync", listener),
      onStatus: (listener) =>
        provider.on("status", (event) => listener(event.status)),
      onClosed: (listener) =>
        provider.on("closed", (event) => listener(event.code)),
      destroy: () => provider.destroy(),
    };
  };
}

type RemoteState = {
  user?: RemoteUser;
  reading?: unknown;
  cursor?: unknown;
};
type RemoteUser = {
  name?: unknown;
  colorId?: unknown;
  color?: unknown;
  colorLight?: unknown;
};

/**
 * 相手のカーソルに、サーバーが付けた付箋の色 ID から色を当てる。
 * カーソルの線は濃い色（accentColor、白と 3:1 以上）、選択範囲は付箋の地の色にする（DESIGN.md の作者色）。
 * y-codemirror.next は user.color と user.colorLight を読むので、相手の状態にその場で書き足す。
 */
function paintPeers(awareness: Awareness): PrdPeer[] {
  const peers: PrdPeer[] = [];
  for (const [clientId, state] of awareness.getStates()) {
    if (clientId === awareness.clientID) continue;
    const remote = state as RemoteState;
    const user = remote.user;
    if (!user || typeof user.name !== "string") continue;
    // 盤面に札があるだけの人は数えない（開いていない人が見ているように見えないように）。
    if (remote.reading !== true && remote.cursor == null) continue;
    const color = NoteColorSchema.safeParse(user.colorId);
    if (color.success) {
      const style = NOTE_COLOR_STYLES[color.data];
      // 線は白地で 3:1 以上の濃い色、選択範囲は付箋の地の色。名前の札は白地に本文色で出す（テーマ）。
      user.color = style.accentColor;
      user.colorLight = style.backgroundColor;
    }
    peers.push({
      clientId,
      name: user.name,
      colorId: color.success ? color.data : null,
    });
  }
  return peers.sort((a, b) => a.clientId - b.clientId);
}

function samePeers(a: PrdPeer[], b: PrdPeer[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (peer, index) =>
        peer.clientId === b[index]?.clientId &&
        peer.name === b[index]?.name &&
        peer.colorId === b[index]?.colorId,
    )
  );
}

/** 成果の PRD を同時に書く文書につなぐ。画面を離れたら閉じる。 */
export function usePrdDoc(
  roomId: string,
  options: {
    connect?: ConnectPrdDoc;
    /** 自分がいま PRD を開いているか。ほかの人の「一緒に書いている人」に出るかが決まる。既定は開いている。 */
    reading?: boolean;
  } = {},
): {
  doc: Y.Doc | null;
  awareness: Awareness | null;
  status: PrdDocStatus;
  peers: PrdPeer[];
} {
  const connect = options.connect;
  const reading = options.reading ?? true;
  const [session, setSession] = useState<{
    doc: Y.Doc;
    awareness: Awareness;
  } | null>(null);
  const [status, setStatus] = useState<PrdDocStatus>("connecting");
  const [peers, setPeers] = useState<PrdPeer[]>([]);

  useEffect(() => {
    const doc = new Y.Doc();
    const connection = (connect ?? connectWebsocket(roomId))(doc);
    const awareness = connection.awareness;
    let closed = false;
    let synced = false;
    // y-codemirror.next より先に登録し、描く前に色を当てる。
    const onChange = () =>
      setPeers((current) => {
        const next = paintPeers(awareness);
        return samePeers(current, next) ? current : next;
      });
    awareness.on("change", onChange);
    const unreachable = setTimeout(() => {
      if (!closed && !synced) setStatus("unreachable");
    }, PRD_DOC_UNREACHABLE_MS);
    connection.onSync((value) => {
      if (closed || !value) return;
      synced = true;
      clearTimeout(unreachable);
      setStatus("synced");
    });
    connection.onStatus((value) => {
      if (closed) return;
      if (value === "disconnected" && synced) setStatus("offline");
    });
    connection.onClosed(() => {
      closed = true;
      clearTimeout(unreachable);
      setStatus("closed");
    });
    setSession({ doc, awareness });
    setStatus("connecting");
    return () => {
      clearTimeout(unreachable);
      awareness.off("change", onChange);
      connection.destroy();
      doc.destroy();
      setSession(null);
      setPeers([]);
    };
  }, [roomId, connect]);

  const awareness = session?.awareness ?? null;
  useEffect(() => {
    awareness?.setLocalStateField("reading", reading);
    // 入力欄はフォーカスが外れてもカーソルを消さないので、閉じたら外す。残すと閉じた後も名札が出続ける。
    if (!reading) awareness?.setLocalStateField("cursor", null);
  }, [awareness, reading]);

  return {
    doc: session?.doc ?? null,
    awareness: session?.awareness ?? null,
    status,
    peers,
  };
}
