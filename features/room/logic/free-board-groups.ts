import type { PersistentGroup } from "@/contracts/grouping";

export type FreeBoardGroupActions = {
  // 2 枚以上を選び、まだ同じ顔ぶれのグループになっていなければ、グループにできる。
  canGroup: boolean;
  // 選んだ付箋が入っているグループ。解くときはこれを全部解く。
  containing: PersistentGroup[];
};

// フリーボードで選んだ付箋に出す、グループの操作を決める。
export function freeBoardGroupActions(
  selectedIds: readonly string[],
  groups: readonly PersistentGroup[],
): FreeBoardGroupActions {
  const containing = groups.filter((group) =>
    group.noteIds.some((id) => selectedIds.includes(id)),
  );
  const same =
    containing.length === 1 &&
    containing[0]?.noteIds.length === selectedIds.length &&
    selectedIds.every((id) => containing[0]?.noteIds.includes(id));
  return { canGroup: selectedIds.length >= 2 && !same, containing };
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// 新しいグループの仮の名前に使う文字。使われていない最初の A〜Z、尽きたら数字。
export function nextFreeBoardGroupLetter(
  groups: readonly PersistentGroup[],
  nameOf: (letter: string) => string,
): string {
  const used = new Set(groups.map((group) => group.name));
  for (const letter of LETTERS) if (!used.has(nameOf(letter))) return letter;
  return String(groups.length + 1);
}
