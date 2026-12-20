// このタブで見ているのが展示のデモかの印。計測のイベントに `demo: true` を付けるのに使う。
const STORAGE_KEY = "idea-boost:demo-session";

// QR の参加リンクに付ける目印。ログイン画面では戻り先（next）の中に入る。
const DEMO_LINK_QUERY = "from=demo";

export const DEMO_PATH = "/demo";
/** 1 人で見るデモ。パスは同じなので、デモを開いた数（/demo の閲覧）に入る。 */
export const SOLO_DEMO_PATH = `${DEMO_PATH}?solo`;

export function withDemoLinkMark(url: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}${DEMO_LINK_QUERY}`;
}

export function hasDemoLinkMark(from: string | string[] | undefined): boolean {
  return from === "demo";
}

export function markDemoSession(demo: boolean): void {
  try {
    if (demo) sessionStorage.setItem(STORAGE_KEY, "1");
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 保存できないタブでは、URL の目印だけで見分ける。
  }
}

export function isDemoSession(): boolean {
  if (typeof window === "undefined") return false;
  const { pathname, search } = window.location;
  // ホームへ戻ったら、次に作るルームはふつうのルームとして数える。
  if (pathname === "/home") markDemoSession(false);
  const query = new URLSearchParams(search);
  const next = query.get("next") ?? "";
  if (
    pathname === DEMO_PATH ||
    query.get("from") === "demo" ||
    next === DEMO_PATH ||
    next === SOLO_DEMO_PATH ||
    next.includes(DEMO_LINK_QUERY)
  )
    markDemoSession(true);
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return pathname === DEMO_PATH || query.get("from") === "demo";
  }
}
