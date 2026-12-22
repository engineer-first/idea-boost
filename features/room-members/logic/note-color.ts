import type { NoteColor } from "@/contracts/room-protocol";
import { SAMPLE_NOTE_COLORS } from "@/lib/sample-note-colors";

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
  // 地と同じ系統の濃い色（案E の表の枠の色）。付箋には付けず、淡い地の色が白い面に溶けてしまう所
  // （見ている画面の枠・その表示の縁、参加者の一覧のアイコンの輪と色見本の縁）で使う。
  // 同じ値の色どうしがあるため、人を見分ける主役は地の色（色見本の塗り）にし、この色だけに頼らない。
  accentColor: string;
  avatarClassName: string;
};

function noteColorStyle(
  backgroundColor: string,
  accentColor: string,
): NoteColorStyle {
  return {
    backgroundColor,
    foregroundColor: FOREGROUND_COLOR,
    accentColor,
    avatarClassName: AVATAR_BORDER_CLASS_NAME,
  };
}

// 並びは割り当ての順（contracts/room-protocol.ts の MEMBER_COLOR_ASSIGNMENT_ORDER）。
export const NOTE_COLOR_STYLES: Record<NoteColor, NoteColorStyle> = {
  yellow: noteColorStyle(SAMPLE_NOTE_COLORS.yellow, "#BA8A12"), // 1. 黄色
  blue: noteColorStyle("#86B4F9", "#5688D3"), // 2. 青
  pink: noteColorStyle(SAMPLE_NOTE_COLORS.pink, "#AA6C75"), // 3. 薄い赤
  green: noteColorStyle("#77C7BE", "#05948A"), // 4. 濃い青緑
  purple: noteColorStyle("#6AE08D", "#0FA83C"), // 5. 緑
  orange: noteColorStyle("#DAEBFE", "#6683A3"), // 6. 薄い水色
  teal: noteColorStyle("#FD9AE7", "#D55AC8"), // 7. ピンク
  red: noteColorStyle("#FFB575", "#DA792B"), // 8. オレンジ
  indigo: noteColorStyle("#D8C1AB", "#99795A"), // 9. ベージュ
  lime: noteColorStyle("#FF9E9E", "#DB4F4F"), // 10. 赤
  fuchsia: noteColorStyle("#FFD2F2", "#D55AC8"), // 11. 薄いピンク
  cyan: noteColorStyle(SAMPLE_NOTE_COLORS.cyan, "#759F38"), // 12. 薄い黄緑
  amber: noteColorStyle("#B2D0FE", "#5688D3"), // 13. 薄い青
  emerald: noteColorStyle("#B3E65F", "#759F38"), // 14. 黄緑
  violet: noteColorStyle("#9CE6FF", "#0E9DCD"), // 15. 水色
  rose: noteColorStyle("#81E7DE", "#11A293"), // 16. 青緑
  sky: noteColorStyle("#FED9C5", "#A0755E"), // 17. 薄いオレンジ
  stone: noteColorStyle("#E0DAFE", "#8179A3"), // 18. 薄い紫
  slate: noteColorStyle("#FFF79E", "#BA8A12"), // 19. 薄い黄色
  zinc: noteColorStyle("#B8ACFB", "#8167E5"), // 20. 紫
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
