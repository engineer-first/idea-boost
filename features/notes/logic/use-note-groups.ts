"use client";

// 永続グループ（付箋のまとまり）の状態とプロトコル化の hook（ボード画面専用）。
// 作成・改名は楽観更新し、確定・他者の変更は group:updated / group:deleted で
// 畳み込む。
import { useCallback, useState } from "react";
import type { PersistentGroup } from "@/contracts/grouping";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

export type UseNoteGroupsResult = {
  groups: PersistentGroup[];
  applyMessage: (message: ServerMessage) => void;
  // exclusive: 付箋を前のグループから抜く（フリーボード。付箋は 1 つのグループにだけ入る）。
  createGroup: (
    name: string,
    noteIds: string[],
    options?: { exclusive?: boolean },
  ) => void;
  renameGroup: (groupId: string, name: string) => void;
  deleteGroup: (groupId: string) => void;
};

export function useNoteGroups({
  send,
}: {
  send: (message: ClientMessage) => void;
}): UseNoteGroupsResult {
  const [groups, setGroups] = useState<PersistentGroup[]>([]);

  const applyMessage = useCallback((message: ServerMessage) => {
    if (message.type === "notes:moved") {
      setGroups(message.groups);
      return;
    }
    if (message.type === "snapshot") {
      setGroups(message.groups || []);
      return;
    }
    if (message.type === "group:updated") {
      setGroups((current) => {
        const index = current.findIndex((g) => g.id === message.group.id);
        if (index >= 0) {
          const next = [...current];
          next[index] = message.group;
          return next;
        }
        return [...current, message.group];
      });
      return;
    }
    if (message.type === "group:deleted") {
      setGroups((current) => current.filter((g) => g.id !== message.groupId));
    }
  }, []);

  const createGroup = useCallback(
    (name: string, noteIds: string[], options?: { exclusive?: boolean }) => {
      const newGroup = {
        id: crypto.randomUUID(),
        name,
        noteIds,
      };
      // 付箋は 1 つのグループにだけ入る。前のグループから抜き、2 枚未満なら解く
      // （確定はサーバーの group:updated / group:deleted で届く）。
      setGroups((current) => [
        ...current.flatMap((group) => {
          if (!options?.exclusive) return [group];
          const remaining = group.noteIds.filter((id) => !noteIds.includes(id));
          if (remaining.length === group.noteIds.length) return [group];
          return remaining.length >= 2
            ? [{ ...group, noteIds: remaining }]
            : [];
        }),
        newGroup,
      ]);
      send({
        type: "group:create",
        group: {
          ...newGroup,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
    },
    [send],
  );

  const renameGroup = useCallback(
    (groupId: string, name: string) => {
      setGroups((current) =>
        current.map((g) => (g.id === groupId ? { ...g, name } : g)),
      );
      send({ type: "group:update-name", groupId, name });
    },
    [send],
  );

  const deleteGroup = useCallback(
    (groupId: string) => {
      setGroups((current) => current.filter((g) => g.id !== groupId));
      send({ type: "group:delete", groupId });
    },
    [send],
  );

  return { groups, applyMessage, createGroup, renameGroup, deleteGroup };
}
