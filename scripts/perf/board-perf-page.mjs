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
    commitLog: [],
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
      const before = state.renders;
      const cardsBefore = state.byName.NoteCard ?? 0;
      if (countRenders) countRendered(root.current);
      // コミットごとの [時刻, 描き直した部品の数, そのうち付箋カード]。同じ操作で付箋を 2 回描き直して
      // いないかを見る（PERF_BOARD_COMMITS=1。部品の名前は PERF_BOARD_NAMES=1 のビルドでだけ分かる）。
      state.commitLog.push([
        Math.round(performance.now()),
        state.renders - before,
        (state.byName.NoteCard ?? 0) - cardsBefore,
      ]);
    },
  };
  // 開いてから付箋が出るまでの長いタスク（開く速さを測る）。
  state.loadLongTasks = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      state.loadLongTasks.push({ at: entry.startTime, ms: entry.duration });
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((list) => {
    if (!state.recording) return;
    for (const entry of list.getEntries()) state.longTasks.push(entry.duration);
  }).observe({ type: "longtask", buffered: false });
  const markInput = (event) => {
    if (state.recording) state.pendingInputs.push(event.timeStamp);
  };
  for (const type of ["pointermove", "wheel"])
    window.addEventListener(type, markInput, { capture: true, passive: true });
  // 文字の入力は、押してからその文字が描かれるまで（次のフレームを描き終えた後）を遅れとする。
  window.addEventListener(
    "keydown",
    (event) => {
      if (!state.recording) return;
      const at = event.timeStamp;
      requestAnimationFrame(() => {
        const painted = new MessageChannel();
        painted.port1.onmessage = () =>
          state.latencies.push(performance.now() - at);
        painted.port2.postMessage(null);
      });
    },
    { capture: true, passive: true },
  );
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
    commitLog: [],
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
    commitLog: state.commitLog,
  };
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

/**
 * 数人が同時に、それぞれ別の付箋を掴んで動かし続ける（1 人あたり 40ms ごと。本物の送る間隔と同じ）。
 * 本人が触る 1 枚目の付箋は動かさない。
 */
export function startCrowd(people) {
  const perf = window.__ibPerf;
  const movers = Array.from({ length: people }, (_, index) => ({
    userId:
      index === 0
        ? perf.peerId
        : `dddddddd-dddd-4ddd-8ddd-${String(index).padStart(12, "0")}`,
    noteId: perf.noteIds[index + 1],
    operationId: crypto.randomUUID(),
    sequence: 0,
  }));
  window.__ibCrowdTimers = movers.map((mover, index) =>
    setInterval(() => {
      mover.sequence += 1;
      const x = 300 + index * 180 + Math.sin(mover.sequence / 6) * 150;
      const y = 260 + Math.cos(mover.sequence / 9 + index) * 160;
      perf.serverMessage({
        type: "notes:move-preview",
        operationId: mover.operationId,
        userId: mover.userId,
        phaseRevision: 0,
        sequence: mover.sequence,
        leaseMs: 5000,
        positions: [
          {
            noteId: mover.noteId,
            x,
            y,
            positionRevision: 0,
            visibilityRevision: 0,
          },
        ],
      });
      perf.serverMessage({
        type: "cursor:updated",
        cursor: {
          userId: mover.userId,
          name: `計測の相手 ${index + 1}`,
          color: ["blue", "pink", "green", "yellow"][index % 4],
          x: x + 20,
          y: y + 20,
          draggingNoteId: mover.noteId,
        },
      });
    }, 40),
  );
}

export function stopCrowd() {
  for (const timer of window.__ibCrowdTimers ?? []) clearInterval(timer);
}

/**
 * ほかの人の動きがどれだけ遅れ、どれだけ滑らかに見えるか。相手が一定の速さで付箋を右へ動かし、
 * 届いた位置と画面に出ている位置の差を、フレームごとに読む。
 * lagMs は届いた最新の位置からの遅れ、unevenness はフレームごとの進みのばらつき（0 が一定）。
 */
export async function followPeer(intervals) {
  const perf = window.__ibPerf;
  const noteId = perf.noteIds[1];
  const operationId = crypto.randomUUID();
  const speed = 0.4; // 盤面の px / ms
  const cursorSelector = `[data-testid="remote-cursor-${perf.peerId}"]`;
  const send = (sequence, x) => {
    const y = 300;
    perf.serverMessage({
      type: "notes:move-preview",
      operationId,
      userId: perf.peerId,
      phaseRevision: 0,
      sequence,
      leaseMs: 5000,
      positions: [{ noteId, x, y, positionRevision: 0, visibilityRevision: 0 }],
    });
    perf.serverMessage({
      type: "cursor:updated",
      cursor: {
        userId: perf.peerId,
        name: "計測の相手",
        color: "blue",
        x,
        y,
        draggingNoteId: noteId,
      },
    });
  };
  const card = document.querySelector(`[data-board-note-id="${noteId}"]`);
  // 付箋は盤面の px がそのまま left に出る。カーソルは拡大率の掛かった transform なので、
  // 止まっている 2 点で合わせる。カーソルを出さない盤面では付箋だけを読む。
  const noteX = () => Number.parseFloat(getComputedStyle(card).left);
  const cursorX = () => {
    const cursor = document.querySelector(cursorSelector);
    return cursor ? new DOMMatrix(getComputedStyle(cursor).transform).m41 : 0;
  };
  send(1, 100);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const at100 = cursorX();
  send(2, 200);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const scale = (cursorX() - at100) / 100;
  const samples = [];
  const startedAt = performance.now();
  let running = true;
  const truth = (now) => 200 + (now - startedAt) * speed;
  // コマの処理がすべて済んで、画面に出る値になってから読む。
  const painted = new MessageChannel();
  let frameAt = 0;
  painted.port1.onmessage = () => {
    if (!running) return;
    samples.push({
      at: frameAt,
      note: noteX(),
      cursor: 100 + (cursorX() - at100) / scale,
      truth: truth(frameAt),
    });
  };
  const loop = (now) => {
    if (!running) return;
    frameAt = now;
    painted.port2.postMessage(null);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  let sequence = 2;
  for (const wait of intervals) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    sequence += 1;
    send(sequence, truth(performance.now()));
  }
  running = false;
  perf.serverMessage({ type: "notes:move-ended", operationId });
  const settled = samples.filter((sample) => sample.at - startedAt > 300);
  const summarize = (key) => {
    const lags = settled
      .map((sample) => (sample.truth - sample[key]) / speed)
      .sort((a, b) => a - b);
    const steps = settled
      .slice(1)
      .map(
        (sample, index) =>
          (sample[key] - settled[index][key]) /
          (sample.at - settled[index].at) /
          speed,
      );
    const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
    const deviation = Math.sqrt(
      steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / steps.length,
    );
    return {
      lagMs: Math.round(lags[lags.length >> 1]),
      lagP95: Math.round(lags[Math.floor(lags.length * 0.95)]),
      unevenness: Math.round((deviation / mean) * 100) / 100,
    };
  };
  return {
    note: summarize("note"),
    cursor: scale > 0 ? summarize("cursor") : null,
  };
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
      // フリーボードは盤面の背景の上に、付箋を並べる空の層（board-canvas）が重なる。
      const hit = document.elementFromPoint(x, y);
      if (
        hit === background ||
        hit?.getAttribute("data-testid") === "board-canvas"
      )
        return { x, y };
    }
  return null;
}

/**
 * 付箋が count 枚描かれるまでの時間（ページを開き始めてから）と、その間の長いタスク。
 * @param {number} count
 */
export function openedMetrics(count) {
  const cards = document.querySelectorAll("[data-testid='note-card']").length;
  const now = performance.now();
  const tasks = window.__ibProbe.loadLongTasks.filter((task) => task.at < now);
  return {
    ready: cards >= count,
    openMs: Math.round(now),
    longTasks: tasks.length,
    longTaskMs: Math.round(tasks.reduce((sum, task) => sum + task.ms, 0)),
  };
}

/** 工程を 1 つ進めた通知を、本人の接続へ流す（ステップの切り替えの重さを測る）。 */
export function advanceStep(next) {
  window.__ibPerf.serverMessage({
    type: "phase:updated",
    phase: next,
    phaseRevision: 1,
  });
}

/** 付箋カードが n 枚以上描かれたか（開き終わったかを見る）。 */
export function cardsAtLeast(n) {
  return document.querySelectorAll("[data-testid='note-card']").length >= n;
}
