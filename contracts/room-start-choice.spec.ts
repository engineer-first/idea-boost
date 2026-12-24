import { expect, it } from "vitest";
import { DemoThemeIdSchema } from "./demo-room";
import { DEMO_THEME_IDS, isDemoThemeId } from "./demo-theme-id";
import { RoomStartChoiceSchema } from "./room-recipes";
import { isRoomStartChoice, ROOM_START_CHOICES } from "./room-start-choice";

it.each([...ROOM_START_CHOICES, "", "unknown", null, 1])(
  "作り方 %s を、zod を使わない判定でもスキーマと同じに見分ける",
  (value) => {
    expect(isRoomStartChoice(value)).toBe(
      RoomStartChoiceSchema.safeParse(value).success,
    );
  },
);

it.each([...DEMO_THEME_IDS, "", "unknown", null, 1])(
  "デモのテーマ %s を、zod を使わない判定でもスキーマと同じに見分ける",
  (value) => {
    expect(isDemoThemeId(value)).toBe(
      DemoThemeIdSchema.safeParse(value).success,
    );
  },
);
