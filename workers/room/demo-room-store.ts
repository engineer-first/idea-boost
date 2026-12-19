import {
  DEMO_IDEA_POSITIONS,
  DEMO_THEMES,
  type DemoRoom,
  type DemoThemeId,
  DemoThemeIdSchema,
} from "../../contracts/demo-room";

// 展示のデモのルームか。行が無いルームはふつうのルーム。
export function getDemoTheme(sql: SqlStorage): DemoThemeId | null {
  const row = sql.exec("SELECT theme FROM demo_room WHERE id = 1").toArray()[0];
  const parsed = DemoThemeIdSchema.safeParse(row?.theme);
  return parsed.success ? parsed.data : null;
}

export function isDemoRoom(sql: SqlStorage): boolean {
  return getDemoTheme(sql) !== null;
}

// 見本を入れられるのは、ルームを作った人だけ。
export function isRoomCreator(sql: SqlStorage, userId: string): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM room_creation_marker WHERE id = 1 AND host_id = ?1",
        userId,
      )
      .toArray().length > 0
  );
}

export function readDemoRoom(sql: SqlStorage, userId: string): DemoRoom | null {
  const theme = getDemoTheme(sql);
  return theme ? { theme, isFacilitator: isRoomCreator(sql, userId) } : null;
}

// 共有のステップに入って盤面へ出た見本のアイデアを、重ならないよう 2 軸マップに散らして置く。
export function placeDemoIdeas(sql: SqlStorage): void {
  const theme = getDemoTheme(sql);
  if (!theme) return;
  DEMO_THEMES[theme].notes[3].forEach((content, index) => {
    const position = DEMO_IDEA_POSITIONS[index];
    if (position)
      sql.exec(
        "UPDATE notes SET x = ?1, y = ?2 WHERE phase = 3 AND visibility = 'shared' AND content = ?3",
        position.x,
        position.y,
        content,
      );
  });
}
