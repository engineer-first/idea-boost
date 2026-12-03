import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ArrowRight, Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RoomStepPhase } from "@/contracts/phase";
import { MemberAvatar } from "@/features/room-members";
import { BoardCharacter } from "../molecules/board-character";
import { NextStepButton } from "../molecules/next-step-button";
import { PhaseStepTrail } from "../molecules/phase-step-trail";
import {
  ProposalAvatars,
  ProposalBoard,
  ProposalCharacter,
  ProposalMenuDots,
} from "./proposal-1203-frame";

// 案：上部のまとまり（2026-12-03 の画面収録、指摘 9・10・11・15・16・22・23）。
// - テーマをステップの帯の真上にまとめる（線で区切った1つの部品）。未設定なら出さない。
// - 「次のステップへ」を帯の右隣へ。矢印だけにすると「採用すると次へ」のような
//   待ちの説明が消える懸念（指摘 23）があるので、案ごとに説明の残し方を変える。
// - ヒントくんを左上へ。「あなたの順番です」の出し方。右上の操作欄の余白を詰める。

type Variant = "current" | "a" | "b" | "c";
type Scene = "turn" | "decide";

const THEME = "AIに何を肩代わりさせようか";

const SCENES: ReadonlyArray<{
  scene: Scene;
  phase: RoomStepPhase;
  caption: string;
  hint: string;
}> = [
  {
    scene: "turn",
    phase: { kind: "step", phase: 1, step: 2 },
    caption: "1-2 共有（自分の発表の番）",
    hint: "書いた課題を、順番にみんなへ伝えよう。",
  },
  {
    scene: "decide",
    phase: { kind: "step", phase: 1, step: 5 },
    caption: "1-5 決定（まだ採用していない）",
    hint: "投票を見ながら、取り組む課題を決めよう。",
  },
];

function TurnBanner() {
  return (
    <div className="board-hud flex items-center gap-3 rounded-2xl border-2 border-primary bg-primary-soft px-4 py-2 shadow-tool">
      <ProposalAvatarsOne />
      <span className="flex flex-col">
        <span className="font-bold text-primary-strong">あなたの順番です</span>
        <span className="text-sm text-primary-strong">
          マイ付箋をボードに出して説明しよう
        </span>
      </span>
    </div>
  );
}

function ProposalAvatarsOne() {
  return (
    <MemberAvatar
      name="あおい"
      color="yellow"
      avatarId="face-01"
      size={36}
      isMe
    />
  );
}

function ThemeLine() {
  return (
    <button
      type="button"
      className="group flex w-full items-center justify-center gap-1.5 px-3 pt-1.5 pb-1 text-sm font-bold"
    >
      {THEME}
      <Pencil
        aria-hidden="true"
        className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100"
      />
    </button>
  );
}

function SceneView({
  scene,
  phase,
  caption,
  hint,
  variant,
}: {
  scene: Scene;
  phase: RoomStepPhase;
  caption: string;
  hint: string;
  variant: Variant;
}) {
  // 自分の番で付箋を1枚出したかどうか（案B・Cで「あなたの順番です」を畳む）。
  const [sharedOne, setSharedOne] = useState(false);
  const isDecide = scene === "decide";
  const isTurn = scene === "turn";
  const next = (
    <NextStepButton
      disabled={isDecide}
      waiting={isDecide ? { kind: "decision" } : undefined}
      onPress={() => undefined}
      nextStepLabel={
        variant === "current" ? (isDecide ? "2-1 個人" : "1-3 整理") : undefined
      }
    />
  );
  const turnMessage =
    isTurn && !sharedOne
      ? "あなたの順番です。マイ付箋をボードに出して説明しよう。"
      : hint;

  return (
    <section aria-label={caption}>
      <ProposalBoard height={390} notes={false} label={caption}>
        {variant === "current" ? (
          <>
            <span className="board-hud absolute top-3 left-3 rounded-full border border-border bg-background px-3 py-2 text-sm">
              {THEME}
            </span>
            <div className="absolute" style={{ left: 300, top: 12 }}>
              <BoardCharacter message={isTurn ? null : hint} />
            </div>
            <div
              className="absolute left-1/2 -translate-x-1/2"
              style={{ top: 76 }}
            >
              <PhaseStepTrail phase={phase} />
            </div>
            {isTurn ? (
              <div
                className="absolute left-1/2 -translate-x-1/2"
                style={{ top: 130 }}
              >
                <TurnBanner />
              </div>
            ) : null}
            <div className="board-hud absolute top-3 right-3 flex items-center gap-2 rounded-2xl border border-border bg-background p-2 shadow-tool">
              {isTurn ? (
                <span className="flex w-56 items-center gap-2 rounded-xl bg-primary-soft px-2 py-1">
                  <ProposalAvatarsOne />
                  <span className="text-xs font-bold text-primary-strong">
                    発表中 あおい
                  </span>
                </span>
              ) : (
                <ProposalAvatars />
              )}
              {next}
              <ProposalMenuDots />
            </div>
          </>
        ) : null}

        {variant === "a" ? (
          <>
            {/* ヒントくんは左上。吹き出しが今の番も伝える。 */}
            <div className="absolute" style={{ left: 16, top: 12 }}>
              <ProposalCharacter message={turnMessage} />
            </div>
            {/* テーマ・ステップ・次へを1つの部品に。次へは文言つきのボタンのまま。 */}
            <div
              className="board-hud absolute left-1/2 flex -translate-x-1/2 flex-col items-stretch rounded-2xl border border-border bg-background shadow-tool"
              style={{ top: 12 }}
            >
              <ThemeLine />
              <div className="flex items-center gap-2 border-t border-border p-1.5 [&_[data-testid=phase-step-trail]]:border-0 [&_[data-testid=phase-step-trail]]:shadow-none">
                <PhaseStepTrail phase={phase} />
                {next}
              </div>
            </div>
            <div className="board-hud absolute top-3 right-3 flex items-center gap-1 rounded-2xl border border-border bg-background p-1.5 shadow-tool">
              <ProposalAvatars />
              <ProposalMenuDots />
            </div>
          </>
        ) : null}

        {variant === "b" ? (
          <>
            <div className="absolute" style={{ left: 16, top: 12 }}>
              <ProposalCharacter message={hint} />
            </div>
            {/* 矢印だけのボタン。待ちの説明は帯の下に小さく出す。 */}
            <div
              className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-1"
              style={{ top: 12 }}
            >
              <div className="board-hud flex flex-col items-stretch rounded-2xl border border-border bg-background shadow-tool">
                <ThemeLine />
                <div className="flex items-center gap-1 border-t border-border p-1.5 [&_[data-testid=phase-step-trail]]:border-0 [&_[data-testid=phase-step-trail]]:shadow-none">
                  <PhaseStepTrail phase={phase} />
                  <Button
                    type="button"
                    size="icon"
                    aria-label={isDecide ? "採用すると次へ" : "次のステップへ"}
                    disabled={isDecide}
                    className="size-10 rounded-full"
                  >
                    <ArrowRight aria-hidden="true" className="size-5" />
                  </Button>
                </div>
              </div>
              {isDecide ? (
                <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                  付箋を1枚採用すると次へ進めます
                </span>
              ) : null}
            </div>
            <div className="board-hud absolute top-3 right-3 flex items-center gap-1 rounded-2xl border border-border bg-background p-1.5 shadow-tool">
              {isTurn && !sharedOne ? (
                <span className="mr-1 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                  あなたの番
                </span>
              ) : null}
              <ProposalAvatars />
              <ProposalMenuDots />
            </div>
          </>
        ) : null}

        {variant === "c" ? (
          <>
            <div className="absolute" style={{ left: 16, top: 12 }}>
              <ProposalCharacter message={hint} />
            </div>
            <div
              className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-2"
              style={{ top: 12 }}
            >
              <span className="text-sm font-bold">{THEME}</span>
              <PhaseStepTrail phase={phase} />
              {isTurn && !sharedOne ? <TurnBanner /> : null}
            </div>
            <div className="board-hud absolute top-3 right-3 flex items-center gap-2 rounded-2xl border border-border bg-background p-1.5 shadow-tool">
              <ProposalAvatars />
              {next}
              <ProposalMenuDots />
            </div>
          </>
        ) : null}

        {isTurn && variant !== "current" ? (
          <Button
            type="button"
            variant="outline"
            className="absolute"
            style={{ left: 16, bottom: 16 }}
            onClick={() => setSharedOne((value) => !value)}
          >
            {sharedOne ? "（試す）付箋を戻す" : "（試す）付箋を1枚ボードに出す"}
          </Button>
        ) : null}
      </ProposalBoard>
    </section>
  );
}

function TopBarProposal({ variant }: { variant: Variant }) {
  return (
    <div className="flex flex-col gap-1 bg-foreground/10">
      {SCENES.map((item) => (
        <SceneView key={item.scene} {...item} variant={variant} />
      ))}
    </div>
  );
}

const meta = {
  title: "Proposals/1203/2 TopBar",
  component: TopBarProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TopBarProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 今：テーマは左上、ヒントくんは上部中央の左、次へは右上、「次は〜」の小さな説明つき。 */
export const Current: Story = { args: { variant: "current" } };

/** 案A：テーマ・ステップ・次へ（文言つき）を中央の1つの部品に。ヒントくんは左上で今の番も話す。 */
export const ProposalA: Story = { args: { variant: "a" } };

/** 案B：案Aの次へを矢印にし、押せない理由は帯の下に小さく出す。番は右上の「あなたの番」。 */
export const ProposalB: Story = { args: { variant: "b" } };

/** 案C：次へは右上のまま（「次は〜」を消して詰める）。テーマは帯の上、番の帯は1枚出したら消す。 */
export const ProposalC: Story = { args: { variant: "c" } };
