"use client";
import { CircleAlert, CircleSlash, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { CompletedScene } from "@/contracts/completed-rooms";
import { cn } from "@/lib/utils";
import { CompletedBoardThumbnail } from "./completed-board-thumbnail";
import { CompletedBoardView } from "./completed-board-view";
import {
  isFetchableScene,
  type SceneBoardState,
  type SceneBoards,
} from "./use-completed-scene-boards";

export type CompletedHistoryViewProps = {
  scenes: readonly CompletedScene[];
  boards: SceneBoards;
  selectedIndex: number;
  onSelect: (index: number) => void;
  onRetry: () => void;
};

// 盤面の左上に重ねる場面の名前の札の高さ。付箋はその下から描く。
const NAME_TAG_SPACE = 48;
// 記録がなく、見返せない場面。斜線の地で、読みに行っても出ないことを形で示す。
const NO_RECORD_SURFACE =
  "bg-[repeating-linear-gradient(135deg,var(--color-canvas)_0_12px,var(--color-muted)_12px_24px)]";

/**
 * 検討の経緯：いまの場面の盤面を大きく出し、その下に場面の小さな絵と名前の帯を並べる。
 * 帯を押すか ← → で場面を移る。置き場（ページの節・キャンバスに重ねる面）は親が決める。
 * 盤面は置き場の幅いっぱいに、帯と合わせて 1 画面に収まる高さで出す。
 * 付箋が読めない大きさになる 2 軸の場面だけ、盤面を縦に伸ばし、置き場ごと縦に動かして見る。帯はそのとき画面の下に留める。
 */
export function CompletedHistoryView({
  scenes,
  boards,
  selectedIndex,
  onSelect,
  onRetry,
}: CompletedHistoryViewProps) {
  const t = useTranslations("app.completedRoomDetail");
  const scene = scenes[selectedIndex];
  const name = t(`scenes.${scene.kind}`);
  const regionRef = useRef<HTMLElement>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // キーで移ったあと、どこへ入力の位置を移すか。
  const focusAfterMove = useRef<"board" | "strip" | null>(null);
  useEffect(() => {
    const target = focusAfterMove.current;
    focusAfterMove.current = null;
    if (target === "board") regionRef.current?.focus();
    if (target === "strip") thumbRefs.current[selectedIndex]?.focus();
  }, [selectedIndex]);
  const move = (event: KeyboardEvent, delta: -1 | 1) => {
    const next = selectedIndex + delta;
    if (next < 0 || next >= scenes.length) return;
    event.preventDefault();
    focusAfterMove.current = (event.target as HTMLElement).closest(
      "[data-history-strip]",
    )
      ? "strip"
      : "board";
    onSelect(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (event.key === "ArrowLeft") move(event, -1);
    if (event.key === "ArrowRight") move(event, 1);
  };
  return (
    // --completed-board-cover：下に留めた帯の高さ。盤面の全文をその上に出す。
    // biome-ignore lint/a11y/noStaticElementInteractions: ← → で場面を移る受け口。場面を選ぶ操作そのものは帯のボタンが持つ
    <div
      className="space-y-3 [--completed-board-cover:8.5rem]"
      onKeyDown={onKeyDown}
    >
      <section
        ref={regionRef}
        tabIndex={-1}
        aria-label={name}
        className="relative isolate min-h-[var(--completed-board-screen)] overflow-hidden rounded-xl border bg-canvas [--completed-board-screen:max(320px,calc(100dvh-172px))] focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none"
      >
        <SceneStage
          scene={scene}
          state={boards[scene.kind]}
          onRetry={() => {
            // 押したボタンは読み込み中の表示に替わって消えるので、フォーカスを盤面に残す。
            regionRef.current?.focus();
            onRetry();
          }}
        />
        <p className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border bg-background px-3 py-1 text-sm font-bold shadow-tool sm:text-base">
          <span className="truncate">{name}</span>
          {scenes.length > 1 ? (
            <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums sm:text-sm">
              {t("scenePosition", {
                index: selectedIndex + 1,
                total: scenes.length,
              })}
            </span>
          ) : null}
        </p>
      </section>
      {scenes.length > 1 ? (
        // 盤面を縦に伸ばした場面でも、帯は画面の下に留めて切らさない。
        <nav
          aria-label={t("sceneLabel")}
          data-history-strip
          className="sticky bottom-0 z-30 -mb-3 bg-background pb-3"
        >
          <ul className="flex snap-x gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:overflow-visible sm:pb-0">
            {scenes.map((item, index) => {
              const current = index === selectedIndex;
              return (
                <li
                  key={item.kind}
                  className="w-36 shrink-0 snap-start sm:w-auto"
                >
                  <button
                    ref={(element) => {
                      thumbRefs.current[index] = element;
                    }}
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => onSelect(index)}
                    className={cn(
                      "flex h-full w-full flex-col overflow-hidden rounded-lg border-2 bg-background text-left transition-colors focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none",
                      current
                        ? "border-primary"
                        : "border-border hover:border-line-strong",
                    )}
                  >
                    <span className="relative block h-16 w-full sm:h-20">
                      <SceneThumbnail scene={item} state={boards[item.kind]} />
                    </span>
                    <span
                      className={cn(
                        "block min-h-10 flex-1 px-2 py-1 text-xs leading-snug font-bold sm:text-sm",
                        current
                          ? "bg-primary-soft text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {t(`scenes.${item.kind}`)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}

function SceneStage({
  scene,
  state,
  onRetry,
}: {
  scene: CompletedScene;
  state: SceneBoardState | undefined;
  onRetry: () => void;
}) {
  const t = useTranslations("app.completedRoomDetail");
  if (state?.status === "loaded" && state.response.board)
    return (
      // 場面ごとに作り直し、前の場面で開いた全文を次の盤面へ持ち越さない。
      <CompletedBoardView
        key={state.response.board.kind}
        board={state.response.board}
        insetTop={NAME_TAG_SPACE}
      />
    );
  if (state?.status === "error")
    return (
      <StageMessage icon={<CircleAlert className="size-7" />}>
        <p role="alert">{t("sceneLoadFailed")}</p>
        <RetryButton onRetry={onRetry} />
      </StageMessage>
    );
  if (!state || state.status === "loading") {
    if (isFetchableScene(scene))
      return (
        <div role="status" className="absolute inset-0 grid place-items-center">
          <span
            aria-hidden="true"
            className="size-8 animate-spin rounded-full border-4 border-border border-t-primary motion-reduce:animate-none"
          />
          <span className="sr-only">{t("sceneLoading")}</span>
        </div>
      );
  }
  const status =
    state?.status === "loaded" ? state.response.scene.status : scene.status;
  if (status === "pending")
    return (
      <StageMessage icon={<Clock className="size-7" />}>
        <p>{t("sceneStatus.pending")}</p>
        <RetryButton onRetry={onRetry} />
      </StageMessage>
    );
  // 保存済みでも盤面がないときは、記録を読めなかったものとして扱う。
  return (
    <div className={cn("absolute inset-0", NO_RECORD_SURFACE)}>
      <StageMessage icon={<CircleSlash className="size-7" />}>
        <p>{t(`sceneStatus.${status === "saved" ? "missing" : status}`)}</p>
      </StageMessage>
    </div>
  );
}

function StageMessage({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="absolute inset-0 grid place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center text-base text-muted-foreground">
        <span
          aria-hidden="true"
          className="grid size-14 place-items-center rounded-full bg-muted"
        >
          {icon}
        </span>
        {children}
      </div>
    </div>
  );
}

function RetryButton({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("app.completedRoomDetail");
  return (
    <Button className="min-h-11" variant="outline" onClick={onRetry}>
      {t("retry")}
    </Button>
  );
}

function SceneThumbnail({
  scene,
  state,
}: {
  scene: CompletedScene;
  state: SceneBoardState | undefined;
}) {
  if (state?.status === "loaded" && state.response.board)
    return (
      <span className="absolute inset-0 bg-canvas p-1">
        <CompletedBoardThumbnail board={state.response.board} />
      </span>
    );
  if (state?.status === "error")
    return (
      <span className="absolute inset-0 grid place-items-center bg-canvas text-muted-foreground">
        <CircleAlert aria-hidden="true" className="size-5" />
      </span>
    );
  if (!state || state.status === "loading") {
    if (isFetchableScene(scene))
      return (
        <span className="absolute inset-0 animate-pulse bg-muted motion-reduce:animate-none" />
      );
  }
  const status =
    state?.status === "loaded" ? state.response.scene.status : scene.status;
  if (status === "pending")
    return (
      <span className="absolute inset-0 grid place-items-center bg-canvas text-muted-foreground">
        <Clock aria-hidden="true" className="size-5" />
      </span>
    );
  return <span className={cn("absolute inset-0", NO_RECORD_SURFACE)} />;
}
