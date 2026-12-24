import { getNoteHeight, NOTE_WIDTH } from "./board";
import type { ProtocolNote } from "./room-protocol";

type Note = ProtocolNote;

export interface PersistentGroup {
  id: string;
  name: string;
  noteIds: string[];
}

export interface RenderGroup {
  id: string;
  name: string; // 空文字の場合は名前なし（外枠）
  x: number;
  y: number;
  width: number;
  height: number;
  isTemp?: boolean;
  persistentGroupId?: string;
  representativeNoteId?: string; // 新規登録用
  hue?: number;
}

const DISTANCE_THRESHOLD = 60;
const GROUP_PADDING = 16;

// 高さは付箋ごとに 1 回だけ求めて渡す（組ごとに求めると、300 枚で約 4.5 万回になる）。
function isClose(a: Note, aHeight: number, b: Note, bHeight: number): boolean {
  const dx = Math.max(
    0,
    Math.max(a.x, b.x) - Math.min(a.x + NOTE_WIDTH, b.x + NOTE_WIDTH),
  );
  const dy = Math.max(
    0,
    Math.max(a.y, b.y) - Math.min(a.y + aHeight, b.y + bHeight),
  );
  return dx <= DISTANCE_THRESHOLD && dy <= DISTANCE_THRESHOLD;
}

// 連結成分（孤立ノードも含めてすべて）を計算
export function calculateClusters(notes: Note[]): string[][] {
  if (notes.length === 0) {
    return [];
  }

  // 1. 近い付箋の組を集める。左から順に見て、横に離れすぎた所で打ち切る
  // （全部の組を比べると 300 枚で約 4.5 万組になり、付箋を動かす間は毎コマ計算するので重い）。
  const heights = notes.map((note) =>
    getNoteHeight(note.content, note.fontSize),
  );
  const fromLeft = notes.map((_, index) => index);
  fromLeft.sort((a, b) => notes[a].x - notes[b].x);
  const close: number[][] = notes.map(() => []);
  for (let left = 0; left < fromLeft.length; left++) {
    const i = fromLeft[left];
    const reach = notes[i].x + NOTE_WIDTH + DISTANCE_THRESHOLD;
    for (let right = left + 1; right < fromLeft.length; right++) {
      const j = fromLeft[right];
      if (notes[j].x > reach) break;
      if (isClose(notes[i], heights[i], notes[j], heights[j])) {
        close[i].push(j);
        close[j].push(i);
      }
    }
  }
  // 隣の並びは渡された付箋の順にそろえる（まとまりの中の並びが、保存するグループの並びになる）。
  const adj = new Map<string, string[]>();
  for (const [index, neighbors] of close.entries())
    adj.set(
      notes[index].id,
      neighbors.sort((a, b) => a - b).map((neighbor) => notes[neighbor].id),
    );

  // 2. 連結成分の抽出 (DFS)
  const visited = new Set<string>();
  const clusters: string[][] = [];

  for (const note of notes) {
    if (visited.has(note.id)) {
      continue;
    }

    const cluster: string[] = [];
    const stack = [note.id];
    visited.add(note.id);

    while (stack.length > 0) {
      const currId = stack.pop();
      if (!currId) {
        continue;
      }
      cluster.push(currId);

      const neighbors = adj.get(currId) || [];
      for (const neighborId of neighbors) {
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          stack.push(neighborId);
        }
      }
    }

    clusters.push(cluster);
  }

  return clusters;
}

// メンバーシップの自動再編成
export function reorganizeGroups(
  notes: Note[],
  currentGroups: PersistentGroup[],
): PersistentGroup[] {
  const clusters = calculateClusters(notes);
  const newGroups: PersistentGroup[] = [];
  const processedGroupIds = new Set<string>();

  // グループ（名前と ID）は、元のメンバーが最も多く残るまとまり（居場所）にだけ残す。
  // 1 枚だけ別のまとまりへ動かした付箋は、行き先では無所属として扱う。こうしないと、
  // 動かした 1 枚が行き先で支配的なグループになり、行き先に元のグループの名前が付く。
  // 同数なら、まとまりのうち元のメンバーが占める割合が大きいほうを居場所にする。
  const homeClusterIndex = new Map<string, number>();
  for (const group of currentGroups) {
    let best = -1;
    let bestCount = 0;
    let bestShare = 0;
    clusters.forEach((cluster, index) => {
      const count = cluster.filter((id) => group.noteIds.includes(id)).length;
      if (count === 0) return;
      const share = count / cluster.length;
      if (count > bestCount || (count === bestCount && share > bestShare)) {
        best = index;
        bestCount = count;
        bestShare = share;
      }
    });
    if (best >= 0) homeClusterIndex.set(group.id, best);
  }

  for (const [clusterIndex, cluster] of clusters.entries()) {
    // このクラスターに含まれる付箋が、以前どのグループに属していたかをカウント
    const prevGroupCounts = new Map<string, number>();
    const noteIdToPrevGroup = new Map<string, string>();

    for (const noteId of cluster) {
      const exists = notes.some((n) => n.id === noteId);
      if (!exists) {
        continue;
      }

      const g = currentGroups.find((group) => group.noteIds.includes(noteId));
      if (g && homeClusterIndex.get(g.id) === clusterIndex) {
        prevGroupCounts.set(g.id, (prevGroupCounts.get(g.id) || 0) + 1);
        noteIdToPrevGroup.set(noteId, g.id);
      }
    }

    const presentGroupIds = Array.from(prevGroupCounts.keys());

    if (presentGroupIds.length === 0) {
      // 新規無名クラスター
      continue;
    }

    // 支配的グループを求める
    let dominantGroupId = presentGroupIds[0];
    let maxCount = prevGroupCounts.get(dominantGroupId) || 0;
    for (const gid of presentGroupIds) {
      const count = prevGroupCounts.get(gid) || 0;
      if (count > maxCount) {
        maxCount = count;
        dominantGroupId = gid;
      }
    }

    for (const groupId of presentGroupIds) {
      const originalGroup = currentGroups.find((g) => g.id === groupId);
      if (!originalGroup) {
        continue;
      }
      processedGroupIds.add(groupId);

      const newNoteIds: string[] = [];

      for (const noteId of cluster) {
        const prevGid = noteIdToPrevGroup.get(noteId);
        if (prevGid === groupId) {
          newNoteIds.push(noteId);
        } else if (!prevGid && groupId === dominantGroupId) {
          // 無所属の付箋は、このクラスター内の支配的なグループに加入
          newNoteIds.push(noteId);
        }
      }

      // メンバー数が2個以上残っている場合のみグループを存続
      if (newNoteIds.length >= 2) {
        const idExists = newGroups.some((g) => g.id === originalGroup.id);
        const nextId = idExists ? crypto.randomUUID() : originalGroup.id;

        newGroups.push({
          ...originalGroup,
          id: nextId,
          noteIds: newNoteIds,
        });
      }
    }
  }

  return newGroups;
}

function calculateBoundingBox(notes: Note[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of notes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NOTE_WIDTH);
    maxY = Math.max(maxY, n.y + getNoteHeight(n.content, n.fontSize));
  }

  return {
    x: minX - GROUP_PADDING,
    y: minY - GROUP_PADDING,
    width: maxX - minX + 2 * GROUP_PADDING,
    height: maxY - minY + 2 * GROUP_PADDING,
  };
}

// 0 始まりの連番を A..Z, AA, AB.. へ変換する
function toAlphaLabel(index: number): string {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

// 仮グループを枠の上から下、同じ高さなら左から右の順で「グループ A, B, C…」と命名する。
// 保存済みグループが同じ名前を使っている場合は、その名前を飛ばして重複を避ける。
function assignTempGroupNames(
  renderGroups: RenderGroup[],
  persistentGroups: PersistentGroup[],
): void {
  const used = new Set(persistentGroups.map((g) => g.name));
  const temps = renderGroups
    .filter((rg) => rg.isTemp)
    .sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));

  let index = 0;
  for (const temp of temps) {
    let name = `グループ ${toAlphaLabel(index)}`;
    while (used.has(name)) {
      index += 1;
      name = `グループ ${toAlphaLabel(index)}`;
    }
    temp.name = name;
    index += 1;
  }
}

// グループの枠の色を決める並び順の鍵。所属する付箋の最小の ID で、保存前後で変わらない。
export function groupColorKey(noteIds: readonly string[]): string {
  return [...noteIds].sort()[0] ?? "";
}

// 描画用のグループ枠計算
export function calculateRenderGroups(
  notes: Note[],
  groups: PersistentGroup[],
): RenderGroup[] {
  const allClusters = calculateClusters(notes);
  // 描画対象は要素数2以上のクラスターのみ
  const clusters = allClusters.filter((c) => c.length >= 2);
  const renderGroups: RenderGroup[] = [];
  // renderGroups と同じ順に、各枠の色の並び順の鍵を持つ。
  const colorKeys: string[] = [];

  for (const cluster of clusters) {
    const clusterNoteIds = new Set(cluster);

    // このクラスターと交差する永続グループを抽出
    const intersectingGroups = groups.filter((g) =>
      g.noteIds.some((id) => clusterNoteIds.has(id)),
    );

    // 各永続グループの実際のアクティブなメンバー（このクラスター内にいる付箋のみ）
    const activeGroups = intersectingGroups
      .map((g) => {
        const activeNotes = notes.filter(
          (n) => g.noteIds.includes(n.id) && clusterNoteIds.has(n.id),
        );
        return {
          ...g,
          activeNotes,
        };
      })
      .filter((ag) => ag.activeNotes.length >= 2);

    const clusterNotes = notes.filter((n) => clusterNoteIds.has(n.id));
    const box = calculateBoundingBox(clusterNotes);

    if (activeGroups.length >= 2) {
      // 合体ケース：入れ子にはせず単一の枠にする。
      // 名前は最もアクティブメンバー数が多い支配的なグループのものを使用。
      let dominant = activeGroups[0];
      let maxCount = dominant.activeNotes.length;
      for (const ag of activeGroups) {
        if (ag.activeNotes.length > maxCount) {
          maxCount = ag.activeNotes.length;
          dominant = ag;
        } else if (ag.activeNotes.length === maxCount) {
          if (ag.id < dominant.id) {
            dominant = ag;
          }
        }
      }

      renderGroups.push({
        id: `combined-${cluster.sort().join(",")}`,
        name: dominant.name,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        persistentGroupId: dominant.id,
      });
    } else if (activeGroups.length === 1) {
      // 単一グループケース
      renderGroups.push({
        id: `${activeGroups[0].id}-${cluster.sort().join(",")}`,
        name: activeGroups[0].name,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        persistentGroupId: activeGroups[0].id,
      });
    } else {
      // 新規仮グループケース
      const sortedIds = cluster.sort();
      renderGroups.push({
        id: `temp-${sortedIds.join(",")}`,
        name: "",
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        isTemp: true,
        representativeNoteId: sortedIds[0],
      });
    }
    colorKeys.push(groupColorKey(cluster));
  }

  assignTempGroupNames(renderGroups, groups);

  // 同時表示されているグループの色被りを防ぐため、等間隔の色相(hue)を割り当てる。
  // 並び順の鍵は枠に入る最小の付箋 ID。1-3 を終えて仮グループが新しい ID で保存されても、
  // 1-4 以降（getBoardRenderGroups）が同じ鍵で並べるので色が入れ替わらない。
  const count = renderGroups.length;
  const order = renderGroups
    .map((_, index) => index)
    .sort((a, b) => colorKeys[a].localeCompare(colorKeys[b]));
  order.forEach((groupIndex, rank) => {
    renderGroups[groupIndex].hue = Math.floor((rank * 360) / count);
  });

  return renderGroups;
}
