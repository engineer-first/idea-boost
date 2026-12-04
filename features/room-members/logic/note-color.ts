import type { NoteColor } from "@/contracts/room-protocol";

// 付箋の地の色は Issue #1682 の案E（Miro の 14 色＋足りない 6 色）。
// 保存・通信上の色IDは保ったまま、MEMBER_COLOR_ASSIGNMENT_ORDER の順に案E の 1〜20 番を当てる。
// そのため色IDの名前と表示色は一致しない（表示名は NOTE_COLOR_NAMES を使う）。
// 本文色は全色で共通の暗色にし、付箋・アバター・カーソル名で 7:1 以上を保つ。
// 本文色は DESIGN.md の ink と同じ値。コントラストを計算するため、var() ではなく値で持つ。
const FOREGROUND_COLOR = "#121D2F";
const AVATAR_BORDER_CLASS_NAME = "border-transparent";

type NoteColorStyle = {
  backgroundColor: string;
  foregroundColor: string;
  avatarClassName: string;
};

function noteColorStyle(backgroundColor: string): NoteColorStyle {
  return {
    backgroundColor,
    foregroundColor: FOREGROUND_COLOR,
    avatarClassName: AVATAR_BORDER_CLASS_NAME,
  };
}

// 並びは割り当ての順（contracts/room-protocol.ts の MEMBER_COLOR_ASSIGNMENT_ORDER）。
export const NOTE_COLOR_STYLES: Record<NoteColor, NoteColorStyle> = {
  yellow: noteColorStyle("#FFE86D"), // 1. 黄色
  blue: noteColorStyle("#86B4F9"), // 2. 青
  pink: noteColorStyle("#FDC8CE"), // 3. 薄い赤
  green: noteColorStyle("#77C7BE"), // 4. 濃い青緑
  purple: noteColorStyle("#6AE08D"), // 5. 緑
  orange: noteColorStyle("#DAEBFE"), // 6. 薄い水色
  teal: noteColorStyle("#FD9AE7"), // 7. ピンク
  red: noteColorStyle("#FFB575"), // 8. オレンジ
  indigo: noteColorStyle("#D8C1AB"), // 9. ベージュ
  lime: noteColorStyle("#FF9E9E"), // 10. 赤
  fuchsia: noteColorStyle("#FFD2F2"), // 11. 薄いピンク
  cyan: noteColorStyle("#D1F09F"), // 12. 薄い黄緑
  amber: noteColorStyle("#B2D0FE"), // 13. 薄い青
  emerald: noteColorStyle("#B3E65F"), // 14. 黄緑
  violet: noteColorStyle("#9CE6FF"), // 15. 水色
  rose: noteColorStyle("#81E7DE"), // 16. 青緑
  sky: noteColorStyle("#FED9C5"), // 17. 薄いオレンジ
  stone: noteColorStyle("#E0DAFE"), // 18. 薄い紫
  slate: noteColorStyle("#FFF79E"), // 19. 薄い黄色
  zinc: noteColorStyle("#B8ACFB"), // 20. 紫
};

// 表示色を文字でも識別し、同じ表示名や色の見分けにくさを補う。
export const NOTE_COLOR_NAMES: Record<NoteColor, string> = {
  yellow: "黄色",
  blue: "青",
  pink: "薄い赤",
  green: "濃い青緑",
  purple: "緑",
  orange: "薄い水色",
  teal: "ピンク",
  red: "オレンジ",
  indigo: "ベージュ",
  lime: "赤",
  fuchsia: "薄いピンク",
  cyan: "薄い黄緑",
  amber: "薄い青",
  emerald: "黄緑",
  violet: "水色",
  rose: "青緑",
  sky: "薄いオレンジ",
  stone: "薄い紫",
  slate: "薄い黄色",
  zinc: "紫",
};
