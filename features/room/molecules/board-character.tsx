import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { placeBubbleBesideStepBar } from "../logic/character-bubble-placement";
import { getSettledRect } from "../logic/settled-rect";
import styles from "./board-character.module.css";
import { Hirame } from "./hirame";

export type BoardCharacterProps = {
  message: string | null;
  /** 一言に添えるボタン（フリーボードで差し出す道具など）。吹き出しの中、一言の下に置く。 */
  actions?: ReactNode;
  happy?: boolean;
  /** ふだんのぞいている所。画面にあれば、そこから回りながら飛び出してくる。 */
  perchRef?: RefObject<HTMLElement | null>;
  /** 一言が無い間も左上に居る。誰かが発表している間に使い、番や一言が替わっても出入りさせない。 */
  stays?: boolean;
};

// 話しかけるように一文字ずつ出す。吹き出しが開き終えてから（CSS の開始 300ms）
// 文字数によらずこの時間で全文を出し切り、全体で1秒前後に収める。
const REVEAL_TOTAL_MS = 650;

// 絵文字の組み合わせや国旗を途中で分けないよう、見た目の1文字（書記素）で区切る。
// Intl.Segmenter がない古いブラウザでは、読み込みで壊さずコードポイント単位に戻す。
function splitChars(text: string): string[] {
  if (typeof Intl.Segmenter !== "function") return Array.from(text);
  return Array.from(
    new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text),
    ({ segment }) => segment,
  );
}

const BUBBLE_VARIABLES = [
  "--board-character-bubble-left",
  "--board-character-bubble-top",
  "--board-character-bubble-gap",
  "--board-character-bubble-max-width",
  "--board-character-bubble-white-space",
] as const;

/**
 * 盤面（room-board-view.tsx）が吹き出しを「真下へ」と決めたとき、ステップの帯の左に空きがあれば
 * そこへ置き直す。盤面の決めた値は外側の枠にあり、ここでは内側の枠で上書きする。
 */
function useBubbleBesideStepBar(
  frameRef: RefObject<HTMLDivElement | null>,
  message: string | null,
  enabled: boolean,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 一言が替わると吹き出しの幅が変わるので置き直す
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const slot = frame?.closest('[data-testid="board-character-slot"]');
    const root = frame?.closest('[data-testid="room-board-view-root"]');
    if (!enabled || !frame || !slot || !root) return;
    const reset = () => {
      for (const name of BUBBLE_VARIABLES) frame.style.removeProperty(name);
    };
    const place = () => {
      reset();
      const placedBelow =
        getComputedStyle(frame)
          .getPropertyValue("--board-character-bubble-left")
          .trim() === "0px";
      const bubble = frame.querySelector<HTMLElement>(
        '[data-testid="board-character-bubble"]',
      );
      const bar = root.querySelector('[data-testid="board-step-bar"]');
      if (!placedBelow || !bubble || !bar || bar.getClientRects().length === 0)
        return;
      const placement = placeBubbleBesideStepBar({
        character: getSettledRect(frame),
        stepBar: getSettledRect(bar),
        bubble: { width: bubble.offsetWidth, height: bubble.offsetHeight },
        leftSurfaces: [
          ...root.querySelectorAll(
            '[data-testid="board-context-references"], [data-testid="board-help-panel"] > div',
          ),
        ]
          .filter((element) => element.getClientRects().length > 0)
          .map(getSettledRect),
      });
      if (!placement) return;
      const values = [
        `${placement.left}px`,
        `${placement.top}px`,
        "0px",
        `${placement.maxWidth}px`,
        "normal",
      ];
      BUBBLE_VARIABLES.forEach((name, index) => {
        frame.style.setProperty(name, values[index] ?? "");
      });
    };
    place();
    // 盤面は、画面の幅や決定事項の開け閉めで置き場を決め直すたびに外側の枠へ書く。
    const observer = new MutationObserver(place);
    observer.observe(slot, { attributes: true, attributeFilter: ["style"] });
    // 帯の置き場は見出しの行へ書く。画面の幅が変わると、帯だけが動くことがある。
    const header = root.querySelector('[data-testid="board-header-row"]');
    if (header)
      observer.observe(header, {
        attributes: true,
        attributeFilter: ["style"],
      });
    // 帯の幅は、文字が遅れて届いたときにも変わる。
    const bar = root.querySelector('[data-testid="board-step-bar"]');
    const resized =
      bar && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(place)
        : null;
    if (bar) resized?.observe(bar);
    return () => {
      observer.disconnect();
      resized?.disconnect();
      reset();
    };
  }, [frameRef, message, enabled]);
}

// 話している間（stays なら黙っている間も）置く。次の一言に替わっても絵は残し、吹き出しだけを出し直す。
function TalkingCharacter({
  message,
  actions,
  happy = false,
  perchRef,
  stays = false,
}: BoardCharacterProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const [firstMessage] = useState(message);
  const [entrance, setEntrance] = useState<"pop" | "fly">("pop");
  const measureFlight = useCallback(() => {
    const perch = perchRef?.current;
    const frame = frameRef.current;
    const actor = actorRef.current;
    if (!perch || !frame || !actor || perch.getClientRects().length === 0)
      return;
    // 絵は動きの途中の大きさになるので、動かない枠どうしで距離を測る。
    const from = getSettledRect(perch);
    const to = getSettledRect(frame);
    const x = from.x + from.width / 2 - (to.x + to.width / 2);
    const y = from.y + from.height / 2 - (to.y + to.height / 2);
    for (const [element, sign] of [
      [actor, 1],
      [perch, -1],
    ] as const) {
      element.style.setProperty("--fly-x", `${x * sign}px`);
      element.style.setProperty("--fly-y", `${y * sign}px`);
    }
    setEntrance("fly");
  }, [perchRef]);
  useLayoutEffect(measureFlight, [measureFlight]);
  useBubbleBesideStepBar(
    frameRef,
    message,
    // 居続ける間は決定事項が真下にあり、盤面が決めた置き場でそのまま収まる。
    message !== null && actions === undefined && !stays,
  );
  const chars = splitChars(message ?? "");
  const bubbleStyle = {
    "--char-step": `${REVEAL_TOTAL_MS / Math.max(chars.length, 1)}ms`,
  } as CSSProperties;
  return (
    <div
      ref={frameRef}
      className="pointer-events-none relative flex flex-col items-start gap-1"
      data-testid="board-character"
    >
      {/* スマホでは右端にタイマーの円の幅（72px と余白）を空け、吹き出しで残り時間を隠さない。
          11.25rem は先生の幅と左右の余白にタイマーの幅を足した値。 */}
      {/* 英語の一言は幅の上限より長いものが多いので、1 行に保たず折り返して収める。 */}
      {/* ボタンを添えたときは吹き出しを読み上げから外さず、一言だけを外す（一言は上の枠で読む）。 */}
      {message ? (
        <div
          key={message}
          data-after-flight={
            (entrance === "fly" && message === firstMessage) || undefined
          }
          aria-hidden={actions ? undefined : "true"}
          data-testid="board-character-bubble"
          style={bubbleStyle}
          className={`${styles.bubble} ${actions ? "pointer-events-auto flex flex-col items-start gap-2" : "[[data-board-alert-visible]_&]:invisible"} absolute top-1 left-full ml-1.5 w-max max-w-[min(22rem,calc(100vw-11.25rem))] rounded-2xl rounded-tl-sm border bg-background px-3.5 py-2.5 text-sm text-foreground leading-snug shadow-[0_8px_20px_rgb(0_0_0/0.05)] sm:top-[var(--board-character-bubble-top,0.25rem)] sm:left-[var(--board-character-bubble-left,100%)] sm:ml-[var(--board-character-bubble-gap,0.375rem)] sm:max-w-[var(--board-character-bubble-max-width,22rem)] sm:[white-space:var(--board-character-bubble-white-space,nowrap)] sm:[&:lang(en)]:whitespace-normal [word-break:auto-phrase]`}
        >
          {/* 全文を最初から置いて透明から順に見せるので、表示中も吹き出しの大きさは変わらない。
            文字は並び替わらず key={message} で丸ごと作り直すため、位置を key にする。 */}
          <span aria-hidden="true">
            {chars.map((char, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: 文字の並びは固定で、文が変わると親ごと作り直す
                key={index}
                data-char
                className={styles.char}
                style={{ "--char-index": index } as CSSProperties}
              >
                {char}
              </span>
            ))}
          </span>
          {actions}
        </div>
      ) : null}
      <div
        ref={actorRef}
        data-testid="board-character-actor"
        data-entrance={entrance}
        // ステップの部品は、この絵が出た後に場所が決まり直すことがあるので、動き始めに測り直す。
        onAnimationStart={measureFlight}
        className={`${styles.actor} w-12 origin-bottom min-[640px]:w-16 min-[900px]:w-20`}
      >
        <Hirame mood={happy ? "happy" : "idle"} className="h-auto w-full" />
      </div>
    </div>
  );
}

export function BoardCharacter({
  message,
  actions,
  happy = false,
  perchRef,
  stays = false,
}: BoardCharacterProps) {
  return (
    <>
      {/* 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。 */}
      <p role="status" className="sr-only">
        {message ?? ""}
      </p>
      {message || stays ? (
        <TalkingCharacter
          message={message}
          actions={actions}
          happy={happy}
          perchRef={perchRef}
          stays={stays}
        />
      ) : null}
    </>
  );
}
