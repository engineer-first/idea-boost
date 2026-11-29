// README Runtime のバンドルだけで使う差し替え。features/room-members の公開境界は
// アバター（next/image）も再公開しており、Next.js の外では束ねられない。付箋が使う
// 色の定義だけを、同じ元ファイルからそのまま渡す（tsconfig.json の paths で差し替える）。
export {
  NOTE_COLOR_NAMES,
  NOTE_COLOR_STYLES,
} from "../../../features/room-members/logic/note-color";
