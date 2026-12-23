export const VIEWS = [
  ["list", "一覧"],
  ["now", "今の LP"],
  ["1", "案 1"],
  ["2", "案 2"],
  ["3", "案 3"],
  ["4", "案 4"],
] as const;
export type ViewId = (typeof VIEWS)[number][0];
