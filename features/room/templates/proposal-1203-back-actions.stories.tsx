import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ArrowLeft, MousePointerClick, Undo2, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import type { RoomStepPhase } from "@/contracts/phase";
import { NextStepButton } from "../molecules/next-step-button";
import { PhaseStepTrail } from "../molecules/phase-step-trail";
import {
  ProposalAvatars,
  ProposalBoard,
  ProposalMenuDots,
} from "./proposal-1203-frame";

// 案：前のステップへ戻る操作の置き場所をそろえる（2026-12-03 の画面収録、指摘 24）。
// 戻る操作の洗い出し（develop の 95ba9e6b 時点）
// - 「◯-1に戻って書き足す」：◯-2 の共有が一巡した後と ◯-3。上部右の操作欄の左端。
// - 「もう一度投票する」：◯-5 決定。下部中央の採用バー。
// - 「直前のステップに戻る」：全ステップ。右上「…」のルームメニューの中（取り消しの確認つき）。
// - 「確定を取り消す」：決定した付箋のはんこ。ステップは戻らないので対象外。
// 案はどれも「書き足す」「もう一度投票する」を同じ場所・同じ形（↩＋戻り先のステップ名）にそろえる。
// 「直前のステップに戻る」は、やり直しの取り消しを伴う別の操作なのでメニューに残す。

type Variant = "current" | "a" | "b" | "c";
type Scene = "sharing" | "decide";

const SCENES: ReadonlyArray<{
  scene: Scene;
  phase: RoomStepPhase;
  caption: string;
}> = [
  {
    scene: "sharing",
    phase: { kind: "step", phase: 1, step: 2 },
    caption: "1-2 共有（全員の発表が終わった後）",
  },
  {
    scene: "decide",
    phase: { kind: "step", phase: 1, step: 5 },
    caption: "1-5 決定",
  },
];

function backLabel(scene: Scene, variant: Variant) {
  if (variant === "current") {
    return scene === "sharing" ? "1-1に戻って書き足す" : "もう一度投票する";
  }
  return scene === "sharing" ? "個人に戻って書き足す" : "投票に戻ってやり直す";
}

function BackButton({
  scene,
  variant,
  onPress,
  compact = false,
}: {
  scene: Scene;
  variant: Variant;
  onPress: (label: string) => void;
  compact?: boolean;
}) {
  const label = backLabel(scene, variant);
  return (
    <Button
      type="button"
      variant="outline"
      className={`h-10 gap-2 ${compact ? "px-3" : "px-4"} border-primary/40 bg-primary-soft text-primary-strong hover:bg-primary-soft/80`}
      onClick={() => onPress(label)}
    >
      <Undo2 aria-hidden="true" className="size-4" />
      {label}
    </Button>
  );
}

function DecideBar({
  children,
  showRevote,
}: {
  children?: ReactNode;
  showRevote: boolean;
}) {
  return (
    <div className="board-hud absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl border-2 border-primary bg-background p-2 shadow-tool">
      <span className="flex items-center gap-2 pr-2 text-sm font-bold">
        <span className="inline-flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <MousePointerClick aria-hidden="true" className="size-4" />
        </span>
        採用する付箋をクリック
      </span>
      {showRevote ? (
        <Button type="button" variant="outline" className="h-10">
          もう一度投票する
        </Button>
      ) : null}
      {children}
      <Button type="button" variant="outline" className="h-10 gap-1">
        <X aria-hidden="true" className="size-4" />
        キャンセル
      </Button>
    </div>
  );
}

function Scene({
  scene,
  phase,
  caption,
  variant,
}: {
  scene: Scene;
  phase: RoomStepPhase;
  caption: string;
  variant: Variant;
}) {
  const [pressed, setPressed] = useState<string | null>(null);
  const isDecide = scene === "decide";
  const back = (props?: { compact?: boolean }) => (
    <BackButton
      scene={scene}
      variant={variant}
      onPress={setPressed}
      compact={props?.compact}
    />
  );
  const sharingBackInTopBar =
    variant === "a" || (variant === "current" && scene === "sharing");
  return (
    <section aria-label={caption} className="border-b-4 border-foreground/10">
      <ProposalBoard height={390} notes={false} label={caption}>
        <span className="board-hud absolute top-3 left-3 rounded-full border border-border bg-background px-3 py-2 text-sm">
          AIに何を肩代わりさせようか
        </span>

        {/* 中央：ステップの帯。案Bは帯の左に戻る操作を置く。 */}
        <div
          className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2"
          style={{ top: 76 }}
        >
          {variant === "b" ? (
            <Button
              type="button"
              variant="outline"
              className="board-hud h-10 gap-1.5 rounded-xl px-3 shadow-tool"
              onClick={() => setPressed(backLabel(scene, variant))}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              {scene === "sharing" ? "個人に戻って書き足す" : "投票に戻る"}
            </Button>
          ) : null}
          <PhaseStepTrail phase={phase} />
        </div>

        {/* 右上：操作欄 */}
        <div className="board-hud absolute top-3 right-3 flex items-center gap-2 rounded-2xl border border-border bg-background p-2 shadow-tool">
          {sharingBackInTopBar ? back() : null}
          <ProposalAvatars />
          <NextStepButton
            disabled={isDecide}
            waiting={isDecide ? { kind: "decision" } : undefined}
            emphasized={!isDecide}
            onPress={() => setPressed("次のステップへ")}
          />
          <ProposalMenuDots />
        </div>

        {/* 下部中央 */}
        {variant === "c" ? (
          isDecide ? (
            <DecideBar showRevote={false}>{back({ compact: true })}</DecideBar>
          ) : (
            <div className="board-hud absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-border bg-background p-2 shadow-tool">
              <span className="px-2 text-sm text-muted-foreground">
                発表は終わりました
              </span>
              {back({ compact: true })}
            </div>
          )
        ) : isDecide ? (
          <DecideBar showRevote={variant === "current"} />
        ) : null}

        {pressed ? (
          <p
            role="status"
            style={{ top: 150 }}
            className="absolute left-1/2 -translate-x-1/2 rounded-lg bg-foreground px-3 py-1.5 text-sm text-background"
          >
            押しました：{pressed}（本番では確認を出してから戻ります）
          </p>
        ) : null}

        {variant === "a" && isDecide ? (
          <span className="sr-only">
            案A：決定でも、戻る操作は右上の操作欄の左端
          </span>
        ) : null}
      </ProposalBoard>
    </section>
  );
}

function BackActionsProposal({ variant }: { variant: Variant }) {
  return (
    <div>
      {SCENES.map((item) => (
        <Scene key={item.scene} {...item} variant={variant} />
      ))}
    </div>
  );
}

const meta = {
  title: "Proposals/1203/1 BackActions",
  component: BackActionsProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof BackActionsProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 今：書き足すは右上の操作欄、もう一度投票するは下部中央の採用バー。 */
export const Current: Story = { args: { variant: "current" } };

/** 案A：戻る操作はどのステップでも右上の操作欄の左端（「次のステップへ」と同じ欄）。 */
export const ProposalA: Story = { args: { variant: "a" } };

/** 案B：戻る操作はステップの帯の左隣。帯の右隣の「次へ」（テーマ2）と対になる。 */
export const ProposalB: Story = { args: { variant: "b" } };

/** 案C：戻る操作はどのステップでも下部中央の進行バー。 */
export const ProposalC: Story = { args: { variant: "c" } };
