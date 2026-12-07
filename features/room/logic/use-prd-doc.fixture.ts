// stories・テスト専用。サーバーを使わずに、PRD を同時に書く文書の接続を手元で作る。本番から import しない。
import {
  Awareness,
  type Awareness as AwarenessType,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  modifyAwarenessUpdate,
} from "y-protocols/awareness";
import * as Y from "yjs";
import type { PrdResponse } from "@/contracts/outcome-prd";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import type { NoteColor } from "@/contracts/room-protocol";
import type { ConnectPrdDoc, PrdDocConnection } from "./use-prd-doc";

type Identity = { name: string; colorId: NoteColor };

function connection(
  awareness: AwarenessType,
  options: { synced: boolean; onDestroy?: () => void },
): PrdDocConnection {
  return {
    awareness,
    onSync: (listener) => {
      if (options.synced) queueMicrotask(() => listener(true));
    },
    onStatus: () => {},
    onClosed: () => {},
    destroy: () => {
      options.onDestroy?.();
      awareness.destroy();
    },
  };
}

function seed(doc: Y.Doc, data: PrdResponse) {
  doc.transact(() => {
    for (const section of data.sections)
      if (section.body)
        doc.getText(prdDocTextKey(section.key)).insert(0, section.body);
  });
}

/**
 * 1 人で開いた PRD。data の本文が最初の文として入る。
 * peer を渡すと、ほかの人がその節の位置にカーソルを置いていることにする。
 */
export function previewPrdDoc(
  data: PrdResponse,
  options: {
    synced?: boolean;
    peer?: Identity & { section: string; index: number };
  } = {},
): ConnectPrdDoc {
  return (doc) => {
    seed(doc, data);
    const awareness = new Awareness(doc);
    const peer = options.peer;
    if (peer)
      queueMicrotask(() => {
        const text = doc.getText(prdDocTextKey(peer.section));
        const at = Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(text, peer.index),
        );
        // サーバーが名前と色 ID を付けて届けた、ほかの人の状態。
        awareness.states.set(990001, {
          user: { name: peer.name, colorId: peer.colorId },
          cursor: { anchor: at, head: at },
        });
        awareness.meta.set(990001, { clock: 1, lastUpdated: Date.now() });
        awareness.emit("change", [
          { added: [990001], updated: [], removed: [] },
          "remote",
        ]);
      });
    return connection(awareness, { synced: options.synced ?? true });
  };
}

/**
 * 同じ PRD を開いた 2 人。片方が打った文字とカーソルが、もう片方へ届く（サーバーの代わり）。
 * カーソルの名前と色は、サーバーと同じく本人の申告でなく identity で上書きする。
 */
export function linkedPrdDocs(
  data: PrdResponse,
  people: [Identity, Identity],
): [ConnectPrdDoc, ConnectPrdDoc] {
  const hub = Symbol("hub");
  const members: { doc: Y.Doc; awareness: AwarenessType }[] = [];
  const join =
    (identity: Identity): ConnectPrdDoc =>
    (doc) => {
      const first = members[0];
      if (first) Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), hub);
      else seed(doc, data);
      const awareness = new Awareness(doc);
      const self = { doc, awareness };
      members.push(self);
      doc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin === hub) return;
        for (const other of members)
          if (other !== self) Y.applyUpdate(other.doc, update, hub);
      });
      awareness.on(
        "update",
        (
          change: { added: number[]; updated: number[]; removed: number[] },
          origin: unknown,
        ) => {
          if (origin === hub) return;
          const clients = [
            ...change.added,
            ...change.updated,
            ...change.removed,
          ];
          const update = modifyAwarenessUpdate(
            encodeAwarenessUpdate(awareness, clients),
            (state: Record<string, unknown> | null) =>
              state ? { ...state, user: { ...identity } } : state,
          );
          for (const other of members)
            if (other !== self)
              applyAwarenessUpdate(other.awareness, update, hub);
        },
      );
      return connection(awareness, {
        synced: true,
        onDestroy: () => {
          const index = members.indexOf(self);
          if (index >= 0) members.splice(index, 1);
        },
      });
    };
  return [join(people[0]), join(people[1])];
}
