/** 「1日をふり返る」で選ぶ場面と、そこで起きたこと。文言は messages の app.dayReview に置く。 */
export const DAY_SCENES = [
  "wake",
  "prepare",
  "commute",
  "morning",
  "noon",
  "afternoon",
  "wayHome",
  "night",
] as const;
export type DayScene = (typeof DAY_SCENES)[number];

export const DAY_EVENTS = ["waited", "wavered", "redid", "gaveUp"] as const;
export type DayEvent = (typeof DAY_EVENTS)[number];
