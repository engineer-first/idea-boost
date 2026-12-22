// 絵として置く 3 枚の付箋の地の色。本物の付箋の色（features/room-members の note-color.ts）もこの値を使う。
// 待ちや「見つからない」の画面は、参加者まわりの部品を読み込まずに色だけを使うため、ここに置く。
export const SAMPLE_NOTE_COLORS = {
  yellow: "#FFE86D",
  pink: "#FDC8CE",
  cyan: "#D1F09F",
} as const;
