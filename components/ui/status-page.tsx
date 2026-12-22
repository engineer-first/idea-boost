import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusPageProps = {
  /** 待ち・見つからないを示す絵。失敗では出さない。 */
  art?: ReactNode;
  heading: string;
  description?: string;
  /** 次に押すもの。並べる順に、いちばん押してほしい 1 つを先に置く。 */
  children?: ReactNode;
  /** 待っている間。短い待ちでちらつかないよう、0.3 秒たってから中身を出す（地は最初から出す）。 */
  busy?: boolean;
};

/** 画面の中身がまだ無い・見つからない・出せないときの、画面いっぱいの知らせ。 */
export function StatusPage({
  art,
  heading,
  description,
  children,
  busy = false,
}: StatusPageProps) {
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col items-center overflow-y-auto bg-board-ground p-6 text-foreground">
      <div
        role={busy ? "status" : undefined}
        aria-busy={busy || undefined}
        className={cn(
          "my-auto w-full max-w-110 shrink-0 text-center",
          busy && "animate-in fade-in fill-mode-both delay-300 duration-200",
        )}
      >
        {art ? <div className="mb-7">{art}</div> : null}
        <h1 className="text-[26px] leading-normal font-bold text-balance [word-break:auto-phrase]">
          {heading}
        </h1>
        {description ? (
          <p className="mt-2 text-base leading-relaxed text-pretty text-muted-foreground [word-break:auto-phrase]">
            {description}
          </p>
        ) : null}
        {children ? (
          <div className="mx-auto mt-7 flex max-w-70 flex-col gap-3 *:h-13 *:rounded-full">
            {children}
          </div>
        ) : null}
      </div>
    </main>
  );
}
