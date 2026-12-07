// 盤面の計測（board-perf.mts）が、ブラウザのページの中で実行する関数。
// Playwright が関数の本文を文字列にしてページへ送るので、各関数は外の変数を参照しない。
// scripts の型検査は DOM の型を読まないため、ここだけ JS で書く（note-move-probe-page.mjs と同じ）。

/**
 * ページの読み込み前に入れる計測器。フレーム間隔・長いタスク・入力から画面が変わるまで・
 * React の描画回数を数える。React の DevTools フック（本番ビルドでも呼ばれる）を使う。
 * @param {boolean} countRenders 描画し直した部品の数も数える（木をたどるので重い。時間を測る回とは分ける）
 */
export function installProbe(countRenders) {
  const state = {
    recording: false,
    frames: [],
    lastFrame: 0,
    longTasks: [],
    pendingInputs: [],
    latencies: [],
    commits: 0,
    renders: 0,
    byName: {},
  };
  window.__ibProbe = state;
  const PerformedWork = 1;
  const componentTags = new Set([0, 1, 11, 14, 15]);
  // この回に作り直された枝だけをたどる（React DevTools と同じ見方）。描き直しを省いた枝は、
  // 子の指す先が前回と同じなので下りない。前回の印が残った部品を数えないため。
  function countRendered(fiber) {
    const stack = [fiber];
    while (stack.length > 0) {
      const node = stack.pop();
      const previous = node.alternate;
      if (node.sibling) stack.push(node.sibling);
      if (
        componentTags.has(node.tag) &&
        (previous === null || (node.flags & PerformedWork) === PerformedWork)
      ) {
        state.renders += 1;
        const type = node.type?.render ?? node.type?.type ?? node.type;
        const name = type?.displayName ?? type?.name ?? "?";
        state.byName[name] = (state.byName[name] ?? 0) + 1;
      }
      if (node.child && !(previous && previous.child === node.child))
        stack.push(node.child);
    }
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject() {
      return 1;
    },
    checkDCE() {},
    onScheduleFiberRoot() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      if (!state.recording) return;
      state.commits += 1;
      if (countRenders) countRendered(root.current);
    },
  };
  new PerformanceObserver((list) => {
    if (!state.recording) return;
    for (const entry of list.getEntries()) state.longTasks.push(entry.duration);
  }).observe({ type: "longtask", buffered: false });
  const markInput = (event) => {
    if (state.recording) state.pendingInputs.push(event.timeStamp);
  };
  for (const type of ["pointermove", "wheel"])
    window.addEventListener(type, markInput, { capture: true, passive: true });
  // 入力の後に画面の要素（位置・変形）が変わったら、その後の最初のフレームまでを遅れとする。
  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver(() => {
      if (!state.recording) return;
      const now = performance.now();
      const settled = state.pendingInputs.filter((at) => at <= now);
      if (settled.length === 0) return;
      state.pendingInputs = state.pendingInputs.filter((at) => at > now);
      requestAnimationFrame((frameAt) => {
        for (const at of settled) state.latencies.push(frameAt - at);
      });
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "transform", "d"],
    });
  });
  const loop = (now) => {
    if (state.recording && state.lastFrame > 0)
      state.frames.push(now - state.lastFrame);
    state.lastFrame = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

export function startRecording() {
  Object.assign(window.__ibProbe, {
    recording: true,
    frames: [],
    longTasks: [],
    pendingInputs: [],
    latencies: [],
    commits: 0,
    renders: 0,
    byName: {},
    lastFrame: 0,
  });
}

export function stopRecording() {
  const state = window.__ibProbe;
  state.recording = false;
  return {
    frames: state.frames,
    longTasks: state.longTasks,
    latencies: state.latencies,
    commits: state.commits,
    renders: state.renders,
    byName: state.byName,
  };
}

/** 付箋カードの数（盤面が描き終わったかを見る）。 */
export function noteCardCount() {
  return document.querySelectorAll("[data-testid='note-card']").length;
}

/**
 * ほかの参加者が付箋を 1 枚掴んで動かし続ける（途中位置とカーソルを約 30 回/秒）。
 * 本物の RoomDO が送るのと同じ形の通知を、本人の接続へ流す。
 */
/** ほかの参加者の操作を約 30 回/秒で流す。kind: "both"（移動とカーソル）か "cursor"（カーソルだけ）。 */
export function startPeerMoves(kind = "both") {
  const perf = window.__ibPerf;
  const noteId = perf.noteIds[1];
  const operationId = crypto.randomUUID();
  let sequence = 0;
  window.__ibPeerTimer = setInterval(() => {
    sequence += 1;
    const x = 400 + Math.sin(sequence / 5) * 200;
    const y = 300 + sequence * 2;
    if (kind !== "cursor")
      perf.serverMessage({
        type: "notes:move-preview",
        operationId,
        userId: perf.peerId,
        phaseRevision: 0,
        sequence,
        leaseMs: 5000,
        positions: [
          { noteId, x, y, positionRevision: 0, visibilityRevision: 0 },
        ],
      });
    perf.serverMessage({
      type: "cursor:updated",
      cursor: {
        userId: perf.peerId,
        name: "計測の相手",
        color: "blue",
        x: x + 20,
        y: y + 20,
        draggingNoteId: kind === "cursor" ? null : noteId,
      },
    });
  }, 33);
}

export function stopPeerMoves() {
  clearInterval(window.__ibPeerTimer);
}

/** 本人の接続から送ったメッセージの種類（計測の操作が届いたかを確かめる）。 */
export function sentMessageTypes() {
  return [...window.__ibPerf.sent];
}

/**
 * 盤面の背景が見えている点（付箋や道具の下でない点）。付箋の上を触ると付箋を掴むので、
 * 指でのパンはここから始める。見つからなければ null。
 */
export function backgroundPoint() {
  const background = document.querySelector("[data-canvas-background='true']");
  if (!background) return null;
  const box = background.getBoundingClientRect();
  for (let row = 1; row < 20; row += 1)
    for (let column = 1; column < 10; column += 1) {
      const x = box.left + (box.width * column) / 10;
      const y = box.top + (box.height * row) / 20;
      if (document.elementFromPoint(x, y) === background) return { x, y };
    }
  return null;
}
