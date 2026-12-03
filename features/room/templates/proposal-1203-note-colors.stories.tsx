import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { CSSProperties } from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import { StickyNote } from "@/features/notes";
import {
  MemberAvatar,
  NOTE_COLOR_NAMES,
  NOTE_COLOR_STYLES,
} from "@/features/room-members";
import { PROPOSAL_MEMBERS, ProposalBoard } from "./proposal-1203-frame";

// 案：付箋の色と「誰の付箋か」（2026-12-03 の画面収録、指摘 13・14。hidane の付箋と参加者の枠を参考）。
// - 今の黄色が暗い → 白に寄せたパステルにする。
// - 参加者のアイコンと付箋の色の結びつきを、同じ濃い色の枠・帯で見せる。
// - 本文の色は今と同じ ink（#121D2F）。地とのコントラストは下の表のとおり、どの案も 4.5:1 を大きく超える。
//   （hidane は文字を付箋と同系の色にしていて読みにくい、というオーナーの声があったので、文字色は変えない。）
// - 付箋の操作（ドラッグなど）は変えない。ここでは色と枠だけを差し替える。

type Variant = "current" | "a" | "b" | "c";

const INK = "#121D2F";

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
function rgbToHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b]
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}
/** 白へ ratio だけ寄せる（0 で元の色、1 で白）。 */
function tint(hex: string, ratio: number) {
  const rgb = hexToRgb(hex);
  return rgbToHex(
    rgb.map((v) => v + (255 - v) * ratio) as [number, number, number],
  );
}
/** 黒へ ratio だけ寄せる。 */
function shade(hex: string, ratio: number) {
  const rgb = hexToRgb(hex);
  return rgbToHex(rgb.map((v) => v * (1 - ratio)) as [number, number, number]);
}
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

type Look = {
  fill: string;
  edge: string | null;
  band: boolean;
};

function lookOf(color: NoteColor, variant: Variant): Look {
  const base = NOTE_COLOR_STYLES[color].backgroundColor;
  switch (variant) {
    case "current":
      return { fill: base, edge: null, band: false };
    case "a":
      return { fill: tint(base, 0.55), edge: null, band: false };
    case "b":
      return { fill: tint(base, 0.6), edge: shade(base, 0.25), band: false };
    case "c":
      // 帯の名前も読めるよう、帯は今の色のまま（本文色とのコントラスト 5.7:1 以上）。
      return { fill: tint(base, 0.45), edge: base, band: true };
  }
}

function noteStyle(look: Look, variant: Variant): CSSProperties {
  return {
    ["--background" as string]: look.fill,
    ["--foreground" as string]: INK,
    ...(variant === "b" && look.edge
      ? { outline: `2.5px solid ${look.edge}`, outlineOffset: -2.5 }
      : {}),
  };
}

function ProposalNote({
  index,
  text,
  color,
  variant,
  author,
}: {
  index: number;
  text: string;
  color: NoteColor;
  variant: Variant;
  author: string;
}) {
  const look = lookOf(color, variant);
  return (
    <StickyNote
      noteId={`colors-${index}`}
      color={variant === "current" ? color : null}
      style={variant === "current" ? undefined : noteStyle(look, variant)}
    >
      {look.band && look.edge ? (
        <span
          className="flex h-6 items-center px-3 text-xs font-bold"
          style={{ background: look.edge, color: INK }}
        >
          {author}
        </span>
      ) : null}
      <p className="p-3 text-base leading-relaxed">{text}</p>
    </StickyNote>
  );
}

const NOTES: ReadonlyArray<{
  member: number;
  text: string;
  left: number;
  top: number;
}> = [
  { member: 0, text: "朝の準備に時間がかかる", left: 40, top: 40 },
  { member: 0, text: "会議の議事録が誰にも読まれない", left: 270, top: 70 },
  { member: 1, text: "連絡がチャットとメールに散らばる", left: 500, top: 30 },
  { member: 2, text: "新しい人に仕事を教える時間がない", left: 60, top: 230 },
  { member: 3, text: "資料の最新版がどれか分からない", left: 300, top: 260 },
  { member: 1, text: "経費の申請が毎月ぎりぎりになる", left: 540, top: 220 },
];

function OrderPanel({ variant }: { variant: Variant }) {
  return (
    <div className="board-hud absolute top-4 right-4 w-72 rounded-2xl border border-border bg-background p-4 shadow-tool">
      <p className="mb-2 font-bold">共有する順番</p>
      <ol className="flex flex-col gap-1.5">
        {PROPOSAL_MEMBERS.map((member, index) => {
          const look = lookOf(member.color, variant);
          const ring =
            variant === "current" || variant === "a"
              ? undefined
              : {
                  boxShadow: `0 0 0 3px ${look.edge ?? shade(NOTE_COLOR_STYLES[member.color].backgroundColor, 0.25)}`,
                };
          return (
            <li
              key={member.name}
              className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${index === 0 ? "bg-muted" : ""}`}
            >
              <span className="rounded-full" style={ring}>
                <MemberAvatar
                  name={member.name}
                  color={member.color}
                  avatarId={member.avatarId}
                  size={32}
                  isMe={index === 0 && variant === "current"}
                />
              </span>
              <span className="flex-1">
                {index + 1}. {member.name}
              </span>
              {variant !== "current" ? (
                <span
                  aria-hidden="true"
                  className="h-5 w-7 rounded-sm"
                  style={{
                    background: look.fill,
                    outline: look.edge ? `2px solid ${look.edge}` : undefined,
                    outlineOffset: -2,
                  }}
                />
              ) : null}
              {index === 0 ? <span className="text-sm">発表中</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const PALETTE: ReadonlyArray<NoteColor> = Object.keys(
  NOTE_COLOR_STYLES,
) as NoteColor[];

function PaletteStrip({ variant }: { variant: Variant }) {
  return (
    <div className="bg-background px-4 py-3">
      <p className="mb-2 text-sm font-bold">
        全20色（数字は本文の文字色 #121D2F と地のコントラスト比。基準は 4.5
        以上）
      </p>
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}
      >
        {PALETTE.map((color) => {
          const look = lookOf(color, variant);
          const ratio = contrast(INK, look.fill);
          return (
            <div
              key={color}
              className="flex h-14 flex-col justify-between rounded-md px-1.5 py-1 text-xs"
              style={{
                background: look.fill,
                color: INK,
                outline: look.edge ? `2px solid ${look.edge}` : undefined,
                outlineOffset: -2,
              }}
            >
              <span>{NOTE_COLOR_NAMES[color]}</span>
              <span className="font-bold">{ratio.toFixed(1)}:1</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NoteColorsProposal({ variant }: { variant: Variant }) {
  return (
    <div>
      <ProposalBoard height={470} notes={false} label="1-2 共有">
        {NOTES.map((note, index) => {
          const member = PROPOSAL_MEMBERS[note.member];
          if (!member) return null;
          return (
            <div
              key={note.text}
              className="absolute"
              style={{ left: note.left, top: note.top }}
            >
              <ProposalNote
                index={index}
                text={note.text}
                color={member.color}
                variant={variant}
                author={member.name}
              />
            </div>
          );
        })}
        <OrderPanel variant={variant} />
      </ProposalBoard>
      <PaletteStrip variant={variant} />
    </div>
  );
}

const meta = {
  title: "Proposals/1203/4 NoteColors",
  component: NoteColorsProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NoteColorsProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 今：濃いめの色。参加者のアイコンと付箋の色は、アイコンの背景色でだけつながる。 */
export const Current: Story = { args: { variant: "current" } };

/** 案A：色だけ白へ55%寄せたパステル。枠は付けない。 */
export const ProposalA: Story = { args: { variant: "a" } };

/** 案B：パステル＋同じ色の濃い枠。参加者のアイコンにも同じ濃い色の輪を付ける（hidane 型）。 */
export const ProposalB: Story = { args: { variant: "b" } };

/** 案C：パステル＋付箋の上に名前の入った濃い色の帯。アイコンの輪も同じ色。 */
export const ProposalC: Story = { args: { variant: "c" } };
