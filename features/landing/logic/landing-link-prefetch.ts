// ログインの画面は毎回サーバーで描く（ログイン済みかを見る）ため、既定の先読みでは
// 中身を取らず、押してから取りに行っていた。ログインの画面へ進むリンクだけ丸ごと先読みする。
// ホームなど重い画面は、見えただけで描かせないよう既定のままにする。
export function landingLinkPrefetch(href: string): true | undefined {
  return new URL(href, "https://landing.invalid").pathname === "/login"
    ? true
    : undefined;
}
