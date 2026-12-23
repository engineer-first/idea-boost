// 決まったアイデアのカードの動き。transform と opacity だけを動かし、終わった粒は消す。

const SPARK_COLORS = ["#FFFFFF", "#FFE7A3", "#9CC8FF", "#FFD2F2"];
/** 盤面から集める付箋の上限。多い盤面でも重くしない。 */
export const GATHER_LIMIT = 24;

export type GatherNote = { id: string; color: string; decided: boolean };

export function prefersReducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

/** 終わりまで待てる動き。途中で消された・動きを持たない環境でも止まらずに進む。 */
export async function animate(
  element: Element,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
): Promise<void> {
  if (typeof element.animate !== "function") return;
  await element
    .animate(frames, { fill: "forwards", ...options })
    .finished.catch(() => {});
}

export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 決めた 1 枚を必ず含めて、集める付箋を選ぶ。 */
export function pickGatherNotes(
  notes: readonly GatherNote[],
): readonly GatherNote[] {
  const others = notes.filter((note) => !note.decided);
  const decided = notes.filter((note) => note.decided).slice(0, 1);
  return [...others.slice(0, GATHER_LIMIT - decided.length), ...decided];
}

type GatherPiece = {
  element: HTMLElement;
  x: number;
  y: number;
  scale: number;
  decided: boolean;
};

// 2 軸マップや縮めた盤面では、付箋の本文を大きな字の 1 行だけにして省いている（note-card の
// note-card-clamped-body）。決めた 1 枚は真ん中で大きく見せるので、等倍の字で書き直して読めるようにする。
const READABLE_LINES = 5;
function showWholeText(copy: HTMLElement) {
  for (const body of copy.querySelectorAll<HTMLElement>(
    '[data-testid="note-card-clamped-body"]',
  )) {
    body.style.fontSize = "16px";
    body.style.lineHeight = "24px";
    body.style.setProperty("-webkit-line-clamp", String(READABLE_LINES));
  }
}

// 盤面に見えている付箋の写しを、同じ位置・同じ大きさで重ねる。
function copyOfBoardNote(source: HTMLElement, decided: boolean): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement;
  if (decided) showWholeText(copy);
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    for (const name of ["id", "data-testid", "data-note-id"])
      node.removeAttribute(name);
    // はんこなどを、写した先で動かし直さない。
    node.style.animation = "none";
    node.style.transition = "none";
  }
  Object.assign(copy.style, {
    position: "absolute",
    inset: "0",
    margin: "0",
    transform: "none",
  });
  return copy;
}

function buildPieces(
  layer: HTMLElement,
  notes: readonly GatherNote[],
  noteClassName: string,
  centerY: number,
): { pieces: GatherPiece[]; restore: () => void } {
  const { innerWidth, innerHeight } = window;
  const hidden: HTMLElement[] = [];
  const onBoard = new Map<string, HTMLElement>();
  for (const element of document.querySelectorAll<HTMLElement>(
    '[data-slot="sticky-note"][data-note-id]',
  ))
    if (element.dataset.noteId) onBoard.set(element.dataset.noteId, element);
  const pieces = pickGatherNotes(notes).map((note, index): GatherPiece => {
    const source = onBoard.get(note.id);
    const rect = source?.getBoundingClientRect();
    const visible =
      rect !== undefined &&
      rect.width > 0 &&
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < innerWidth &&
      rect.top < innerHeight;
    const element = document.createElement("div");
    element.className = noteClassName;
    const width = visible && source ? source.offsetWidth : 120;
    const height = visible && source ? source.offsetHeight : 90;
    // 画面の外の付箋は、色だけの紙にして画面の縁から入れる。
    const angle = index * 2.4;
    const x = visible
      ? rect.left + rect.width / 2 - innerWidth / 2
      : Math.cos(angle) * (innerWidth / 2 + 120);
    const y = visible
      ? rect.top + rect.height / 2 - centerY
      : Math.sin(angle) * (innerHeight / 2 + 120);
    const scale = visible ? rect.width / width : 0.7;
    Object.assign(element.style, {
      width: `${width}px`,
      height: `${height}px`,
      marginLeft: `${-width / 2}px`,
      marginTop: `${-height / 2}px`,
      transform: `translate(${x}px, ${y}px) scale(${scale})`,
    });
    if (visible && source) {
      element.append(copyOfBoardNote(source, note.decided));
      source.style.visibility = "hidden";
      hidden.push(source);
    } else element.style.backgroundColor = note.color;
    layer.append(element);
    return { element, x, y, scale, decided: note.decided };
  });
  return {
    pieces,
    restore: () => {
      for (const element of hidden) element.style.visibility = "";
      layer.replaceChildren();
    },
  };
}

/**
 * 盤面の付箋が浮き、渦を巻いて真ん中へ集まる。決めた 1 枚は最後に入る。
 * 返り値の cancel は、飛ばしたときに途中で片付ける。
 */
export function gatherNotes(
  layer: HTMLElement,
  notes: readonly GatherNote[],
  noteClassName: string,
  /** 集まる所の高さ（画面の上から）。パックが出る所に合わせる。 */
  centerY = window.innerHeight / 2,
): { finished: Promise<void>; cancel: () => void } {
  const { pieces, restore } = buildPieces(layer, notes, noteClassName, centerY);
  const others = pieces.filter((piece) => !piece.decided);
  // 遠い付箋から動き出し、近い付箋が後を追う。
  others.sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
  const spread = Math.min(26, 420 / Math.max(1, others.length));
  const fly = async (piece: GatherPiece, delay: number) => {
    const { element, x, y, scale } = piece;
    const tilt = (x > 0 ? 1 : -1) * 5;
    const lifted = `translate(${x}px, ${y - 14}px) rotate(${tilt}deg) scale(${scale * 1.08})`;
    const turn = Math.atan2(y, x) + 1.2;
    const radius = Math.hypot(x, y) * 0.46;
    await animate(
      element,
      [
        { transform: element.style.transform, easing: "ease-out" },
        {
          transform: lifted,
          offset: 0.26,
          easing: "cubic-bezier(.5,0,.8,.6)",
        },
        {
          transform: `translate(${Math.cos(turn) * radius}px, ${Math.sin(turn) * radius}px) rotate(${tilt * 7}deg) scale(${scale * 0.75})`,
          opacity: 1,
          offset: 0.66,
          easing: "cubic-bezier(.3,.3,.7,1)",
        },
        {
          transform: `translate(0px, 0px) rotate(${tilt * 20}deg) scale(${scale * 0.16})`,
          opacity: 0,
        },
      ],
      { duration: 1150, delay },
    );
  };
  // 決めた 1 枚は真ん中の手前で大きくなってから、最後に沈む。
  const flyDecided = async (piece: GatherPiece) => {
    const { element, x, y, scale } = piece;
    const peak = Math.max(scale * 1.25, 1.1);
    element.style.zIndex = "1";
    await animate(
      element,
      [
        { transform: element.style.transform, easing: "ease-out" },
        {
          transform: `translate(${x}px, ${y - 16}px) scale(${scale * 1.1})`,
          offset: 0.2,
          easing: "cubic-bezier(.4,0,.2,1)",
        },
        {
          transform: `translate(0px, -12px) scale(${peak})`,
          offset: 0.66,
          easing: "ease-in-out",
        },
        {
          transform: `translate(0px, -18px) rotate(-2deg) scale(${peak * 1.04})`,
          opacity: 1,
          offset: 0.82,
          easing: "cubic-bezier(.6,0,.9,.4)",
        },
        { transform: "translate(0px, 0px) scale(.2)", opacity: 0 },
      ],
      { duration: 1900 },
    );
  };
  const decided = pieces.find((piece) => piece.decided);
  // 決めた 1 枚が沈みきる前に終わりとし、パックが間を空けずに現れるようにする。
  const settle = async (piece: GatherPiece) => {
    void flyDecided(piece);
    if (typeof piece.element.animate === "function") await wait(1740);
  };
  return {
    finished: Promise.all([
      ...others.map((piece, index) => fly(piece, index * spread)),
      ...(decided ? [settle(decided)] : []),
    ]).then(() => {}),
    cancel: restore,
  };
}

/** 真ん中から光の粒を飛ばす。 */
export function burstSparks(
  layer: HTMLElement,
  className: string,
  count = 30,
): void {
  if (typeof layer.animate !== "function") return;
  const reach = Math.min(360, window.innerWidth * 0.45);
  for (let index = 0; index < count; index++) {
    const spark = document.createElement("i");
    spark.className = className;
    const angle = Math.random() * Math.PI * 2;
    const distance = reach * (0.45 + Math.random() * 0.7);
    const size = 4 + Math.random() * 8;
    spark.style.width = `${size}px`;
    spark.style.height = `${size}px`;
    spark.style.backgroundColor = SPARK_COLORS[index % SPARK_COLORS.length];
    layer.append(spark);
    void animate(
      spark,
      [
        { transform: "translate(0px, 0px) scale(.4)", opacity: 1 },
        { opacity: 1, offset: 0.6 },
        {
          transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance * 0.8}px) rotate(120deg) scale(1)`,
          opacity: 0,
        },
      ],
      {
        duration: 900 + Math.random() * 700,
        easing: "cubic-bezier(.15,.7,.3,1)",
      },
    ).then(() => spark.remove());
  }
}

/** 触った所に合わせて傾け、光らせる。ばねで遅れて付いてくる。 */
export function attachTilt(
  surface: HTMLElement,
  target: HTMLElement,
  maxDegrees: number,
): () => void {
  const rest = { rx: 0, ry: 0, mx: 50, my: 50, hov: 0 };
  let goal = { ...rest };
  const now = { ...rest };
  let frame = 0;
  const step = () => {
    let moving = false;
    for (const key of Object.keys(now) as (keyof typeof now)[]) {
      const left = goal[key] - now[key];
      now[key] += left * 0.14;
      if (Math.abs(left) > 0.01) moving = true;
    }
    target.style.setProperty("--rx", `${now.rx}deg`);
    target.style.setProperty("--ry", `${now.ry}deg`);
    target.style.setProperty("--mx", `${now.mx}%`);
    target.style.setProperty("--my", `${now.my}%`);
    target.style.setProperty("--hov", String(now.hov));
    frame = moving ? requestAnimationFrame(step) : 0;
  };
  const start = () => {
    if (frame === 0) frame = requestAnimationFrame(step);
  };
  const move = (event: PointerEvent) => {
    const rect = surface.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const x = Math.min(1, Math.max(0, px));
    const y = Math.min(1, Math.max(0, py));
    goal = {
      rx: -(y - 0.5) * maxDegrees * 1.6,
      ry: (x - 0.5) * maxDegrees * 2,
      mx: x * 100,
      my: y * 100,
      hov: 1,
    };
    start();
  };
  const leave = () => {
    goal = { ...rest };
    start();
  };
  // 指を離した後も傾いたままにしない。
  const up = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") leave();
  };
  surface.addEventListener("pointermove", move);
  surface.addEventListener("pointerleave", leave);
  surface.addEventListener("pointerup", up);
  surface.addEventListener("pointercancel", leave);
  return () => {
    cancelAnimationFrame(frame);
    surface.removeEventListener("pointermove", move);
    surface.removeEventListener("pointerleave", leave);
    surface.removeEventListener("pointerup", up);
    surface.removeEventListener("pointercancel", leave);
  };
}
