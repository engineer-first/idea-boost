import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  Hand,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  SmilePlus,
  Undo2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CanvasZoomControls } from "../molecules/canvas-zoom-controls";
import { ProposalBoard } from "./proposal-1203-frame";

// 案：ツールバー（2026-12-03 の画面収録、指摘 20。hidane の左の縦の道具と左下のズームを参考）。
// - ボタンを大きくする（今は 28px 角。案は 40〜44px 角）。
// - ズーム（どのステップでも同じ）と、ステップで増減する道具（リアクション・移動の取り消しなど）を別のまとまりに分け、
//   増えた・減ったが分かるようにする。

type Variant = "current" | "a" | "b" | "c";
type Scene = "write" | "share";

const SCENES: ReadonlyArray<{ scene: Scene; caption: string }> = [
  { scene: "write", caption: "1-1 個人（ステップの道具なし）" },
  {
    scene: "share",
    caption: "1-2 共有（リアクション・移動の取り消しが増える）",
  },
];

function ToolButton({
  label,
  children,
  active = false,
  size = 44,
  onClick,
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  size?: number;
  onClick?: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={active ? "secondary" : "ghost"}
          aria-label={label}
          aria-pressed={active}
          className="rounded-xl p-0 [&_svg]:size-5"
          style={{ width: size, height: size }}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function Bar({
  children,
  vertical = false,
  tinted = false,
}: {
  children: ReactNode;
  vertical?: boolean;
  tinted?: boolean;
}) {
  return (
    <div
      className={`board-hud pointer-events-auto flex items-center gap-1 rounded-2xl border border-border p-1.5 shadow-tool ${vertical ? "flex-col" : ""} ${tinted ? "bg-primary-soft" : "bg-background"}`}
    >
      {children}
    </div>
  );
}

function ZoomBar({
  zoom,
  setZoom,
}: {
  zoom: number;
  setZoom: (z: number) => void;
}) {
  return (
    <Bar>
      <ToolButton
        label="キャンバスを縮小"
        size={40}
        onClick={() => setZoom(Math.max(25, zoom - 10))}
      >
        <Minus aria-hidden="true" />
      </ToolButton>
      <Button
        type="button"
        variant="ghost"
        className="h-10 w-16 rounded-xl text-base"
        onClick={() => setZoom(100)}
      >
        {zoom}%
      </Button>
      <ToolButton
        label="キャンバスを拡大"
        size={40}
        onClick={() => setZoom(Math.min(200, zoom + 10))}
      >
        <Plus aria-hidden="true" />
      </ToolButton>
      <span className="mx-0.5 h-6 w-px bg-border" />
      <ToolButton label="付箋全体を表示" size={40}>
        <Maximize2 aria-hidden="true" />
      </ToolButton>
    </Bar>
  );
}

function PointerTools({
  tool,
  setTool,
  size = 44,
}: {
  tool: "select" | "hand";
  setTool: (t: "select" | "hand") => void;
  size?: number;
}) {
  return (
    <>
      <ToolButton
        label="選択ツール"
        active={tool === "select"}
        size={size}
        onClick={() => setTool("select")}
      >
        <MousePointer2 aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label="手のひらツール"
        active={tool === "hand"}
        size={size}
        onClick={() => setTool("hand")}
      >
        <Hand aria-hidden="true" />
      </ToolButton>
    </>
  );
}

function StepTools({ size = 44 }: { size?: number }) {
  return (
    <>
      <ToolButton label="リアクションを送る" size={size}>
        <SmilePlus aria-hidden="true" />
      </ToolButton>
      <ToolButton label="移動を元に戻す" size={size}>
        <Undo2 aria-hidden="true" />
      </ToolButton>
      <ToolButton label="移動をやり直す" size={size}>
        <Redo2 aria-hidden="true" />
      </ToolButton>
    </>
  );
}

function SceneView({
  scene,
  caption,
  variant,
}: {
  scene: Scene;
  caption: string;
  variant: Variant;
}) {
  const [zoom, setZoom] = useState(100);
  const [tool, setTool] = useState<"select" | "hand">("select");
  const hasStepTools = scene === "share";
  return (
    <section aria-label={caption}>
      <ProposalBoard height={390} notes={false} label={caption}>
        {variant === "current" ? (
          <div className="absolute" style={{ left: 12, bottom: 12 }}>
            <CanvasZoomControls
              zoom={zoom / 100}
              interactionTool={tool}
              onToolChange={setTool}
              onZoomOut={() => setZoom(Math.max(25, zoom - 10))}
              onResetZoom={() => setZoom(100)}
              onZoomIn={() => setZoom(Math.min(200, zoom + 10))}
              onFitToNotes={() => undefined}
              moveHistory={
                hasStepTools
                  ? {
                      undo: {
                        label: "移動を元に戻す",
                        reason: null,
                        disabled: false,
                      },
                      redo: {
                        label: "移動をやり直す",
                        reason: null,
                        disabled: true,
                      },
                      pending: false,
                      onUndo: () => undefined,
                      onRedo: () => undefined,
                    }
                  : undefined
              }
              reactionControls={
                hasStepTools
                  ? () => (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="リアクションを送る"
                      >
                        <SmilePlus aria-hidden="true" />
                      </Button>
                    )
                  : undefined
              }
            />
          </div>
        ) : null}

        {variant === "a" ? (
          <>
            {/* 左の縦：指の道具（常に）＋ステップの道具（増減）。左下の横：ズーム。 */}
            <div
              className="absolute flex flex-col items-start gap-2"
              style={{ left: 12, top: 24 }}
            >
              <Bar vertical>
                <PointerTools tool={tool} setTool={setTool} />
                {hasStepTools ? (
                  <>
                    <span className="my-0.5 h-px w-6 bg-border" />
                    <StepTools />
                  </>
                ) : null}
              </Bar>
            </div>
            <div className="absolute" style={{ left: 12, bottom: 12 }}>
              <ZoomBar zoom={zoom} setZoom={setZoom} />
            </div>
          </>
        ) : null}

        {variant === "b" ? (
          <div
            className="absolute flex items-end gap-3"
            style={{ left: 12, bottom: 12 }}
          >
            <Bar>
              <PointerTools tool={tool} setTool={setTool} size={40} />
              <span className="mx-0.5 h-6 w-px bg-border" />
              <ZoomBarInline zoom={zoom} setZoom={setZoom} />
            </Bar>
            {hasStepTools ? (
              <div className="flex flex-col items-start gap-1">
                <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-bold text-background">
                  共有の道具
                </span>
                <Bar>
                  <StepTools size={40} />
                </Bar>
              </div>
            ) : null}
          </div>
        ) : null}

        {variant === "c" ? (
          <div className="absolute" style={{ left: 12, bottom: 12 }}>
            <Bar>
              <PointerTools tool={tool} setTool={setTool} size={40} />
              <span className="mx-0.5 h-6 w-px bg-border" />
              <ZoomBarInline zoom={zoom} setZoom={setZoom} />
              {hasStepTools ? (
                <span className="ml-1 flex items-center gap-1 rounded-xl bg-primary-soft p-1">
                  <StepTools size={36} />
                </span>
              ) : null}
            </Bar>
          </div>
        ) : null}
      </ProposalBoard>
    </section>
  );
}

function ZoomBarInline({
  zoom,
  setZoom,
}: {
  zoom: number;
  setZoom: (z: number) => void;
}) {
  return (
    <>
      <ToolButton
        label="キャンバスを縮小"
        size={40}
        onClick={() => setZoom(Math.max(25, zoom - 10))}
      >
        <Minus aria-hidden="true" />
      </ToolButton>
      <Button
        type="button"
        variant="ghost"
        className="h-10 w-16 rounded-xl text-base"
        onClick={() => setZoom(100)}
      >
        {zoom}%
      </Button>
      <ToolButton
        label="キャンバスを拡大"
        size={40}
        onClick={() => setZoom(Math.min(200, zoom + 10))}
      >
        <Plus aria-hidden="true" />
      </ToolButton>
      <ToolButton label="付箋全体を表示" size={40}>
        <Maximize2 aria-hidden="true" />
      </ToolButton>
    </>
  );
}

function ToolbarProposal({ variant }: { variant: Variant }) {
  return (
    <div className="flex flex-col gap-1 bg-foreground/10">
      {SCENES.map((item) => (
        <SceneView key={item.scene} {...item} variant={variant} />
      ))}
    </div>
  );
}

const meta = {
  title: "Proposals/1203/3 Toolbar",
  component: ToolbarProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ToolbarProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 今：左下の1本に、選択・手のひら・ズーム・リアクション・移動の取り消しが並ぶ（28px 角）。 */
export const Current: Story = { args: { variant: "current" } };

/** 案A：hidane 型。左の縦に指の道具とステップの道具、左下の横にズーム（44px 角）。 */
export const ProposalA: Story = { args: { variant: "a" } };

/** 案B：左下に横2本。いつもの道具とズームの1本、その右にステップの道具の1本が名札つきで出入りする。 */
export const ProposalB: Story = { args: { variant: "b" } };

/** 案C：今の1本のまま大きくし、ステップの道具だけ色の付いた区画にまとめる。 */
export const ProposalC: Story = { args: { variant: "c" } };
