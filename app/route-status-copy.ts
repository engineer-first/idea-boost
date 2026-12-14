export type RouteStatusKind = "not_found" | "error";

export const routeStatusCopy = {
  not_found: {
    title: "ページが見つかりません | Idea Boost",
    heading: "ページが見つかりません",
    description:
      "URLが間違っているか、ページが移動・削除された可能性があります。",
  },
  error: {
    title: "ページを表示できません | Idea Boost",
    heading: "ページを表示できませんでした",
    description: "時間をおいて、もう一度お試しください。",
  },
} as const satisfies Record<
  RouteStatusKind,
  { title: string; heading: string; description: string }
>;

export const routeStatusActionCopy = {
  topLabel: "トップへ戻る",
  backLabel: "前の画面へ戻る",
} as const;

// global-error に渡す ja の app.routeStatus。global-error は全画面の JS に入るため、
// app.json 全体を読み込まず、ここの文言から組み立てる（中身が同じことはテストで確かめる）。
export const routeStatusMessagesJa = {
  notFoundHeading: routeStatusCopy.not_found.heading,
  notFoundDescription: routeStatusCopy.not_found.description,
  errorHeading: routeStatusCopy.error.heading,
  errorDescription: routeStatusCopy.error.description,
  notFoundTitle: routeStatusCopy.not_found.title,
  errorTitle: routeStatusCopy.error.title,
  top: routeStatusActionCopy.topLabel,
  back: routeStatusActionCopy.backLabel,
} as const;
