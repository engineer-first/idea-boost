/**
 * ログインを消した後に LP（/）へ移る。ページを読み直し、ヘッダーなどに残った
 * ログイン中の表示とクライアントの状態を持ち越さない。
 */
export function leaveToLanding(): void {
  window.location.assign("/");
}
