// フリーボードで付箋を落としたときに、グループの出入りを決める。
// フリーボードのグループは近さでなく所属で持つ（選んでまとめる・AI が分ける）。
// 人が付箋を引きずってグループの枠に落とせば入り、枠の外に出せば抜ける。
import { getNoteHeight, NOTE_WIDTH } from "./board";
import type { PersistentGroup } from "./grouping";

type DropNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

// 画面の枠と同じ余白（features/room/logic/board-render-groups.ts）。
const GROUP_PADDING = 16;

type Frame = { left: number; top: number; right: number; bottom: number };

function frameOf(members: readonly DropNote[]): Frame | null {
  if (members.length === 0) return null;
  return {
    left: Math.min(...members.map((note) => note.x)) - GROUP_PADDING,
    top: Math.min(...members.map((note) => note.y)) - GROUP_PADDING,
    right:
      Math.max(...members.map((note) => note.x + NOTE_WIDTH)) + GROUP_PADDING,
    bottom:
      Math.max(
        ...members.map(
          (note) => note.y + getNoteHeight(note.content, note.fontSize),
        ),
      ) + GROUP_PADDING,
  };
}

function contains(frame: Frame, note: DropNote): boolean {
  const x = note.x + NOTE_WIDTH / 2;
  const y = note.y + getNoteHeight(note.content, note.fontSize) / 2;
  return (
    x >= frame.left && x <= frame.right && y >= frame.top && y <= frame.bottom
  );
}

function area(frame: Frame): number {
  return (frame.right - frame.left) * (frame.bottom - frame.top);
}

// before は動かす前の板の付箋、moved は動かした後の付箋。枠は動かす前の位置で決める
// （掴んだときに見えていた枠へ落とす。動かしている間は枠が付箋を追って伸びるため）。
// 付箋の中心を含む枠のグループに入れ（今のグループの枠なら残り）、どの枠にも入らなければ
// 前のグループから抜く。枠が重なるときは小さいほうに入れる。グループの付箋を全部まとめて動かしたときは、
// グループごと動かしたものとして所属を変えない。2 枚未満になったグループは解く。
export function regroupFreeBoardDrop(
  before: readonly DropNote[],
  groups: readonly PersistentGroup[],
  moved: readonly DropNote[],
): PersistentGroup[] {
  const movedIds = new Set(moved.map((note) => note.id));
  const frames = new Map(
    groups.map((group) => [
      group.id,
      frameOf(before.filter((note) => group.noteIds.includes(note.id))),
    ]),
  );
  // グループの付箋が全部動いたか（グループごと動かした）。
  const movedWhole = new Set(
    groups
      .filter((group) => {
        const present = group.noteIds.filter((id) =>
          before.some((note) => note.id === id),
        );
        return present.length > 0 && present.every((id) => movedIds.has(id));
      })
      .map((group) => group.id),
  );
  const next = groups.map((group) => ({
    ...group,
    noteIds: [...group.noteIds],
  }));
  for (const note of moved) {
    const current = next.find((group) => group.noteIds.includes(note.id));
    if (current && movedWhole.has(current.id)) continue;
    // 中心を含む枠のうち、いちばん小さい枠のグループにする（今のグループも同じ扱い）。
    // どの枠にも入らなければ抜く。
    let target: PersistentGroup | undefined;
    let targetArea = Infinity;
    for (const group of next) {
      if (movedWhole.has(group.id)) continue;
      const frame = frames.get(group.id);
      if (!frame || !contains(frame, note) || area(frame) >= targetArea)
        continue;
      target = group;
      targetArea = area(frame);
    }
    if (target === current) continue;
    if (current)
      current.noteIds = current.noteIds.filter((id) => id !== note.id);
    target?.noteIds.push(note.id);
  }
  return next
    .filter((group) => group.noteIds.length >= 2)
    .map((group) => {
      const original = groups.find((item) => item.id === group.id);
      return original &&
        original.noteIds.length === group.noteIds.length &&
        original.noteIds.every((id, index) => group.noteIds[index] === id)
        ? original
        : group;
    });
}
