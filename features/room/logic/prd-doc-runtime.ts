import { Awareness } from "y-protocols/awareness";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { PRD_DOC_ROOM_NAME, prdDocServerUrl } from "@/lib/room-client/ws-url";
import type { ConnectPrdDoc } from "./use-prd-doc";

// 同時に書く文書の部品（yjs・y-websocket）。ルームの最初の JS に入れないよう、use-prd-doc が使うときに読む。

export function createPrdDoc(): Y.Doc {
  return new Y.Doc();
}

export function connectWebsocket(roomId: string): ConnectPrdDoc {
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
