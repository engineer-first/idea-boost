import { z } from "zod";

// 発表やレビューで AI のグループ分けを見せるための、作り物の付箋のセット。
// 本文は RoomDO（workers/room/demo-notes.ts）が持ち、画面はセットの ID だけを送る。
export const DEMO_NOTE_SET_IDS = ["hackathon", "class-retro"] as const;
export const DemoNoteSetIdSchema = z.enum(DEMO_NOTE_SET_IDS);
export type DemoNoteSetId = z.infer<typeof DemoNoteSetIdSchema>;

// ルームの URL にこのクエリを付けると、整理のステップにデモの付箋を入れる入口が出る。
export const DEMO_NOTES_QUERY_PARAM = "demo";

// 入口に枚数を出すための数。RoomDO の本文と同じ数であることを workers のテストで確かめる。
export const DEMO_NOTE_SET_SIZES = {
  hackathon: 43,
  "class-retro": 37,
} as const satisfies Record<DemoNoteSetId, number>;
