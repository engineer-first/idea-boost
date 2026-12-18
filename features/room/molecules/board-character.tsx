import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import styles from "./board-character.module.css";

export type BoardCharacterProps = {
  message: string | null;
  /** 一言に添えるボタン（フリーボードで差し出す道具など）。吹き出しの中、一言の下に置く。 */
  actions?: ReactNode;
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

export function BoardCharacter({ message, actions }: BoardCharacterProps) {
  const chars = message ? splitChars(message) : [];
  const bubbleStyle = {
    "--char-step": `${REVEAL_TOTAL_MS / Math.max(chars.length, 1)}ms`,
  } as CSSProperties;
  return (
    <>
      {/* 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。 */}
      <p role="status" className="sr-only">
        {message ?? ""}
      </p>
      {message ? (
        <div
          key={message}
          className="pointer-events-none relative flex flex-col items-start gap-1"
          data-testid="board-character"
        >
          {/* スマホでは右端にタイマーの円の幅（72px と余白）を空け、吹き出しで残り時間を隠さない。
              11.25rem は先生の幅と左右の余白にタイマーの幅を足した値。 */}
          {/* ボタンを添えたときは吹き出しを読み上げから外さず、一言だけを外す（一言は上の枠で読む）。 */}
          <div
            aria-hidden={actions ? undefined : "true"}
            data-testid="board-character-bubble"
            style={bubbleStyle}
            className={`${styles.bubble} ${actions ? "pointer-events-auto flex flex-col items-start gap-2" : ""} absolute top-1 left-full ml-1.5 w-max max-w-[min(22rem,calc(100vw-11.25rem))] rounded-2xl rounded-tl-sm border bg-background px-3.5 py-2.5 text-sm text-foreground leading-snug shadow-[0_8px_20px_rgb(0_0_0/0.05)] sm:top-[var(--board-character-bubble-top,0.25rem)] sm:left-[var(--board-character-bubble-left,100%)] sm:ml-[var(--board-character-bubble-gap,0.375rem)] sm:max-w-[var(--board-character-bubble-max-width,22rem)] sm:[white-space:var(--board-character-bubble-white-space,nowrap)]`}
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
          <Image
            src="/room/teacher.webp"
            width={118}
            height={139}
            alt=""
            aria-hidden="true"
            className={`${styles.teacher} h-auto w-12 origin-bottom sm:w-14`}
            draggable={false}
          />
        </div>
      ) : null}
    </>
  );
}
