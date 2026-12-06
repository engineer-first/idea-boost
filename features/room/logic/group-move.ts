import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import {
  calculateClusters,
  calculateRenderGroups,
  type PersistentGroup,
} from "@/contracts/grouping";
import type { ProtocolNote } from "@/contracts/room-protocol";

export type GroupMoveTarget = {
  /** まとまりの代表（最も小さい付箋 ID）。一覧の key と選んだ行き先の識別に使う。 */
  id: string;
  /** 名前を付けたグループならその名前。無ければ空文字。 */
  name: string;
  /** 名前が無いときに、どのまとまりかを示す最初の付箋の本文。 */
  sample: string;
  memberIds: string[];
};

// 1-3 で近いまとまりとみなす距離（contracts/grouping.ts と同じ）。
const DISTANCE_THRESHOLD = 60;
// 行き先の付箋との間に空ける幅。まとまりとみなす距離より狭くする。
const GAP = 24;

type Rect = { x: number; y: number; width: number; height: number };

function rectOf(note: ProtocolNote): Rect {
  return {
    x: note.x,
    y: note.y,
    width: NOTE_WIDTH,
    height: getNoteHeight(note.content, note.fontSize),
  };
}

function gap(a: Rect, b: Rect) {
  return {
    dx: Math.max(
      0,
      Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width),
    ),
    dy: Math.max(
      0,
      Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height),
    ),
  };
}

function isClose(a: Rect, b: Rect): boolean {
  const { dx, dy } = gap(a, b);
  return dx <= DISTANCE_THRESHOLD && dy <= DISTANCE_THRESHOLD;
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * スマホ縦の「グループへ移動」で選べる行き先。動かす付箋を除いた 2 枚以上のまとまりのうち、
 * 今その付箋がつながっているまとまりを除く。まとまりの判定と名前は盤面の 1-3 の枠
 * （calculateRenderGroups）と同じく、除外した付箋も含めて数える。
 */
export function getGroupMoveTargets(
  noteId: string,
  notes: ProtocolNote[],
  groups: PersistentGroup[],
): GroupMoveTarget[] {
  const moving = notes.find((note) => note.id === noteId);
  const others = notes.filter((note) => note.id !== noteId);
  const renderGroups = calculateRenderGroups(notes, groups);
  return (
    calculateClusters(others)
      .filter(
        (cluster) =>
          cluster.length >= 2 &&
          // 除外した付箋だけのまとまりは、入れても検討に残らないので行き先にしない。
          cluster.some(
            (id) => others.find((note) => note.id === id)?.excluded === false,
          ),
      )
      .map((cluster) => [...cluster].sort())
      .filter(
        (cluster) =>
          !moving ||
          !cluster.some((id) => {
            const member = others.find((note) => note.id === id);
            return member ? isClose(rectOf(moving), rectOf(member)) : false;
          }),
      )
      .map((memberIds) => {
        // 盤面の枠の id は、所属する付箋の ID を並べたもので終わる。位置でなく所属で枠を合わせる。
        // 動かす付箋とつながっていないまとまりなので、盤面のまとまりと中身が同じになる。
        const frame = renderGroups.find((group) =>
          group.id.endsWith(`-${memberIds.join(",")}`),
        );
        const first = others.find((note) => note.id === memberIds[0]);
        return {
          id: memberIds[0],
          name: frame?.name ?? "",
          sample: first?.content ?? "",
          memberIds,
          order: frame ? [frame.y, frame.x] : [first?.y ?? 0, first?.x ?? 0],
        };
      })
      // 盤面の枠と同じく、上から下、同じ高さなら左から右に並べる。
      .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1])
      .map(({ order: _order, ...target }) => target)
  );
}

/**
 * 付箋を行き先のまとまりの隣へ置く左上の座標。ほかの付箋（除外した付箋を含む）に重ならず、
 * 行き先以外の付箋にはまとまりとみなす距離まで近づかない所を、行き先の付箋の右・下・左・上の
 * 順に、辺に沿って少しずつずらしながら探す。見つからなければ null（指で引いて置いてもらう）。
 */
export function findGroupMovePosition(
  noteId: string,
  notes: ProtocolNote[],
  memberIds: readonly string[],
): { x: number; y: number } | null {
  const moving = notes.find((note) => note.id === noteId);
  if (!moving) return null;
  const width = NOTE_WIDTH;
  const height = getNoteHeight(moving.content, moving.fontSize);
  const others = notes.filter((note) => note.id !== noteId);
  const members = others.filter((note) => memberIds.includes(note.id));
  const outsiders = others.filter((note) => !memberIds.includes(note.id));
  // 右下の付箋から探すと、まとまりの外側へ伸ばす形になり、中の並びを崩さない。
  const ordered = [...members].sort(
    (a, b) => b.y - a.y || b.x - a.x || a.id.localeCompare(b.id),
  );
  // 辺に沿ってずらす量。真横・真下を先に試す。
  const shifts = [0, 40, -40, 80, -80, 120, -120];
  for (const member of ordered) {
    const box = rectOf(member);
    const candidates = [
      ...shifts.map((shift) => ({
        x: box.x + box.width + GAP,
        y: box.y + shift,
      })),
      ...shifts.map((shift) => ({
        x: box.x + shift,
        y: box.y + box.height + GAP,
      })),
      ...shifts.map((shift) => ({ x: box.x - width - GAP, y: box.y + shift })),
      ...shifts.map((shift) => ({ x: box.x + shift, y: box.y - height - GAP })),
    ];
    for (const candidate of candidates) {
      const rect = { ...candidate, width, height };
      if (!isClose(rect, box)) continue;
      if (others.some((note) => overlaps(rect, rectOf(note)))) continue;
      if (outsiders.some((note) => isClose(rect, rectOf(note)))) continue;
      return candidate;
    }
  }
  return null;
}
