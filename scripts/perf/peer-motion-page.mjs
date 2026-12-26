// 相手の速いドラッグを台本どおりに流し、見ている側の付箋とカーソルをコマごとに読む関数。
// Playwright が関数の本文を文字列にしてページへ送るので、外の変数を参照しない（board-perf-page.mjs と同じ）。

/**
 * @param {{ arrivals: { at: number; x: number; release?: boolean }[]; startX: number; endAt: number }} script
 *   相手の位置が届く時刻（ms）と、盤面の px での横の位置。release は離した知らせ（確定）。
 * @returns {Promise<{ at: number; note: number; cursor: number | null }[]>} コマごとの、画面に出ている位置
 */
export async function playPeerDrag({ arrivals, startX, endAt }) {
  const perf = window.__ibPerf;
  const noteId = perf.noteIds[1];
  const card = document.querySelector(`[data-board-note-id="${noteId}"]`);
  // 確定するたびに付箋の版が進む。途中位置は、今の版でないと受け取られない。
  let revision = window.__ibPeerRevision ?? 0;
  const y = 700;
  let operationId = crypto.randomUUID();
  let sequence = 0;
  const cursor = (x, draggingNoteId) =>
    perf.serverMessage({
      type: "cursor:updated",
      cursor: {
        userId: perf.peerId,
        name: "計測の相手",
        color: "blue",
        x,
        y,
        draggingNoteId,
      },
    });
  const preview = (x) => {
    sequence += 1;
    perf.serverMessage({
      type: "notes:move-preview",
      operationId,
      userId: perf.peerId,
      phaseRevision: 0,
      sequence,
      leaseMs: 5000,
      positions: [
        { noteId, x, y, positionRevision: revision, visibilityRevision: 0 },
      ],
    });
    cursor(x, noteId);
  };
  const release = (x) => {
    revision += 1;
    window.__ibPeerRevision = revision;
    perf.serverMessage({
      type: "notes:moved",
      operationId,
      notes: [perf.movedNote(noteId, x, y, revision)],
      groups: [],
      groupRevision: revision,
    });
    cursor(x, null);
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // 台本の始まりに確定させてから掴む（前の台本の終わりの位置を持ち越さない）。
  release(startX);
  await wait(400);
  // 始まりの位置へ寄せる CSS の動きは実時間で進む。時計を手で進めるテストでも、着いてから掴む。
  await Promise.allSettled(
    card.getAnimations().map(({ finished }) => finished),
  );
  operationId = crypto.randomUUID();
  preview(startX);
  await wait(150);
  // 画面の px を盤面の px に直す。付箋が startX に止まっている今の位置を基準にする。
  const zoom = card.getBoundingClientRect().width / card.offsetWidth;
  const origin = card.getBoundingClientRect().left - startX * zoom;
  const toBoard = (left) => (left - origin) / zoom;
  const samples = [];
  const startedAt = performance.now();
  let running = true;
  let frameAt = 0;
  // コマの処理がすべて済み、画面に出る値になってから読む。
  const painted = new MessageChannel();
  painted.port1.onmessage = () => {
    if (!running) return;
    const pointer = document.querySelector(
      `[data-testid="remote-cursor-${perf.peerId}"]`,
    );
    samples.push({
      at: frameAt - startedAt,
      note: toBoard(card.getBoundingClientRect().left),
      cursor: pointer ? toBoard(pointer.getBoundingClientRect().left) : null,
    });
  };
  const loop = (now) => {
    if (!running) return;
    frameAt = now;
    painted.port2.postMessage(null);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  for (const { at, x, release: released } of arrivals) {
    const left = startedAt + at - performance.now();
    if (left > 0) await wait(left);
    if (released) release(x);
    else preview(x);
  }
  await wait(Math.max(0, startedAt + endAt - performance.now()));
  running = false;
  if (!arrivals.at(-1)?.release) release(arrivals.at(-1)?.x ?? startX);
  await wait(400);
  return samples;
}
