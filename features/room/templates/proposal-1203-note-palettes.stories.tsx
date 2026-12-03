import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { CSSProperties } from "react";
import { StickyNote } from "@/features/notes";
import { MemberAvatar } from "@/features/room-members";
import { PROPOSAL_MEMBERS, ProposalBoard } from "./proposal-1203-frame";
import { RESEARCH_PALETTES } from "./proposal-1203-note-palettes";

// 案D〜F：色の研究（カテゴリ色・知覚的に均等な色空間・色覚の多様性・色名）をもとにした 20 色の組み合わせ（Issue #1682 のコメント）。
// - 色は「割り当ての順」に並べてある。参加者は前から順に色をもらう（今の MEMBER_COLOR_ASSIGNMENT_ORDER と同じ考え方）。
// - 本文の色は今と同じ ink（#121D2F）。どの色でも本文とのコントラストは 8:1 以上。
// - type "a" は色だけ、"b" は同じ系統の濃い枠＋参加者のアイコンに同じ色の輪。
// - 付箋の操作（ドラッグなど）は変えない。ここでは色と枠だけを差し替える。

type PaletteKey = keyof typeof RESEARCH_PALETTES;
type Look = "a" | "b";

const INK = "#121D2F";

function luminance(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(
    (v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    },
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

function colorAt(palette: PaletteKey, index: number) {
  const colors = RESEARCH_PALETTES[palette].colors;
  const color = colors[index % colors.length];
  if (!color) throw new Error("palette is empty");
  return color;
}

function noteStyle(
  palette: PaletteKey,
  index: number,
  look: Look,
): CSSProperties {
  const color = colorAt(palette, index);
  return {
    ["--background" as string]: color.fill,
    ["--foreground" as string]: INK,
    ...(look === "b"
      ? { outline: `2.5px solid ${color.edge}`, outlineOffset: -2.5 }
      : {}),
  };
}

const NOTES: ReadonlyArray<{
  member: number;
  text: string;
  left: number;
  top: number;
  selected?: boolean;
}> = [
  { member: 0, text: "朝の準備に時間がかかる", left: 40, top: 40 },
  { member: 0, text: "会議の議事録が誰にも読まれない", left: 270, top: 70 },
  { member: 1, text: "連絡がチャットとメールに散らばる", left: 500, top: 30 },
  { member: 2, text: "新しい人に仕事を教える時間がない", left: 60, top: 230 },
  {
    member: 3,
    text: "資料の最新版がどれか分からない（選択中）",
    left: 300,
    top: 260,
    selected: true,
  },
  { member: 1, text: "経費の申請が毎月ぎりぎりになる", left: 540, top: 220 },
];

function OrderPanel({ palette, look }: { palette: PaletteKey; look: Look }) {
  return (
    <div className="board-hud absolute top-4 right-4 w-72 rounded-2xl border border-border bg-background p-4 shadow-tool">
      <p className="mb-2 font-bold">共有する順番</p>
      <ol className="flex flex-col gap-1.5">
        {PROPOSAL_MEMBERS.map((member, index) => {
          const color = colorAt(palette, index);
          return (
            <li
              key={member.name}
              className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${index === 0 ? "bg-muted" : ""}`}
            >
              <span
                className="rounded-full"
                style={
                  look === "b"
                    ? { boxShadow: `0 0 0 3px ${color.edge}` }
                    : undefined
                }
              >
                <MemberAvatar
                  name={member.name}
                  color={member.color}
                  avatarId={member.avatarId}
                  size={32}
                  style={{ backgroundColor: color.fill }}
                />
              </span>
              <span className="flex-1">
                {index + 1}. {member.name}
              </span>
              {index === 0 ? <span className="text-sm">発表中</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PaletteStrip({ palette, look }: { palette: PaletteKey; look: Look }) {
  return (
    <div className="bg-background px-4 py-3">
      <p className="mb-2 text-sm font-bold">
        {RESEARCH_PALETTES[palette].label}
        （割り当ての順。数字は本文の文字色 #121D2F とのコントラスト比）
      </p>
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}
      >
        {RESEARCH_PALETTES[palette].colors.map((color, index) => (
          <div
            key={color.fill}
            className="flex h-16 flex-col justify-between rounded-md px-1.5 py-1 text-xs"
            style={{
              background: color.fill,
              color: INK,
              outline: look === "b" ? `2.5px solid ${color.edge}` : undefined,
              outlineOffset: -2.5,
            }}
          >
            <span>
              {index + 1}. {color.name}
            </span>
            <span className="font-mono text-[10px]">{color.fill}</span>
            <span className="font-bold">
              {contrast(INK, color.fill).toFixed(1)}:1
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function NotePalettesProposal({
  palette,
  look,
}: {
  palette: PaletteKey;
  look: Look;
}) {
  return (
    <div>
      <ProposalBoard
        height={470}
        notes={false}
        label={`1-2 共有・${look === "a" ? "色だけ（案A 型）" : "濃い枠＋アイコンの輪（案B 型）"}`}
      >
        {NOTES.map((note, index) => (
          <div
            key={note.text}
            className="absolute"
            style={{ left: note.left, top: note.top }}
          >
            <StickyNote
              noteId={`palette-${index}`}
              color={null}
              isSelected={note.selected}
              style={noteStyle(palette, note.member, look)}
            >
              <p className="p-3 text-base leading-relaxed">{note.text}</p>
            </StickyNote>
          </div>
        ))}
        <OrderPanel palette={palette} look={look} />
      </ProposalBoard>
      <PaletteStrip palette={palette} look={look} />
    </div>
  );
}

const meta = {
  title: "Proposals/1203/4b NoteColorsResearch",
  component: NotePalettesProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NotePalettesProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 案D：OKLCH で明るさ・鮮やかさをそろえ、色相を 20 等分。色だけ。 */
export const ProposalD_ColorOnly: Story = { args: { palette: "D", look: "a" } };
/** 案D：濃い枠＋アイコンの輪。 */
export const ProposalD_Edge: Story = { args: { palette: "D", look: "b" } };
/** 案E：Miro の 14 色＋足りない 6 色。色だけ。 */
export const ProposalE_ColorOnly: Story = { args: { palette: "E", look: "a" } };
/** 案E：濃い枠＋アイコンの輪。 */
export const ProposalE_Edge: Story = { args: { palette: "E", look: "b" } };
/** 案F：10 色相×濃い／薄いの 2 段。色だけ。 */
export const ProposalF_ColorOnly: Story = { args: { palette: "F", look: "a" } };
/** 案F：濃い枠＋アイコンの輪（濃い段は暗い枠、薄い段は中くらいの枠）。 */
export const ProposalF_Edge: Story = { args: { palette: "F", look: "b" } };
