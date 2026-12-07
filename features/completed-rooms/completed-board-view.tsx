import { useLocale, useTranslations } from "next-intl";
import {
  getIdeaMapDimensions,
  getNoteHeight,
  NOTE_WIDTH,
} from "@/contracts/board";
import type { CompletedBoard } from "@/contracts/completed-rooms";
import { localizeIdeaMapSettings } from "@/features/room";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
export function CompletedBoardView({ board }: { board: CompletedBoard }) {
  const t = useTranslations("app.completedRoomDetail.board");
  const locale = useLocale() === "en" ? "en" : "ja";
  // 候補の軸は、見る人の言語の名前で示す。
  const axisLabels = board.ideaMapSettings
    ? localizeIdeaMapSettings(board.ideaMapSettings, locale).axisLabels
    : null;
  // 旧サーバーは描き方を送らないので、アイデアのフェーズを 2 軸マップとして読む。
  const map = board.layout ? board.layout === "map" : board.phase === 3;
  const dimensions = getIdeaMapDimensions(board.ideaMapSizeLevel);
  const notes = [...board.notes]
    .sort((a, b) => a.stackOrder - b.stackOrder)
    .map((note) => ({
      note,
      height: getNoteHeight(note.content, note.fontSize),
      x: map
        ? Math.max(
            0,
            Math.min(
              dimensions.width - NOTE_WIDTH,
              (note.x / 100) * dimensions.width - NOTE_WIDTH / 2,
            ),
          )
        : note.x,
      y: map
        ? Math.max(
            0,
            Math.min(
              dimensions.height - getNoteHeight(note.content, note.fontSize),
              ((100 - note.y) / 100) * dimensions.height -
                getNoteHeight(note.content, note.fontSize) / 2,
            ),
          )
        : note.y,
    }));
  const left = Math.min(0, ...notes.map((n) => n.x)) - 40,
    top = Math.min(0, ...notes.map((n) => n.y)) - 40;
  const width =
      Math.max(
        map ? dimensions.width : 0,
        ...notes.map((n) => n.x + NOTE_WIDTH),
      ) -
      left +
      40,
    height =
      Math.max(
        map ? dimensions.height : 0,
        ...notes.map((n) => n.y + n.height),
      ) -
      top +
      40;
  return (
    <section className="space-y-4" aria-label={t("label")}>
      <h3 className="font-semibold">
        {t("noteCount", { count: notes.length })}
      </h3>
      {notes.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <>
          {map && (
            <p className="text-base leading-6 text-muted-foreground">
              {axisLabels ? t("axesCustom", axisLabels) : t("axes")}
            </p>
          )}
          <p className="text-base text-muted-foreground">{t("fullTextHint")}</p>
          <svg
            role="img"
            aria-label={t("mapLabel")}
            viewBox={`${left} ${top} ${width} ${height}`}
            className="max-h-[520px] w-full rounded-lg border bg-muted/20"
          >
            <title>{t("mapTitle")}</title>
            {map && (
              <g className="stroke-border" strokeWidth={3}>
                <line
                  x1={dimensions.width / 2}
                  x2={dimensions.width / 2}
                  y1={0}
                  y2={dimensions.height}
                />
                <line
                  x1={0}
                  x2={dimensions.width}
                  y1={dimensions.height / 2}
                  y2={dimensions.height / 2}
                />
              </g>
            )}
            {board.groups.map((group) => {
              const members = notes.filter((n) =>
                group.noteIds.includes(n.note.id),
              );
              if (!members.length) return null;
              const x = Math.min(...members.map((n) => n.x)) - 15,
                y = Math.min(...members.map((n) => n.y)) - 30;
              return (
                <g key={group.id}>
                  <rect
                    x={x}
                    y={y}
                    width={
                      Math.max(...members.map((n) => n.x + NOTE_WIDTH)) - x + 15
                    }
                    height={
                      Math.max(...members.map((n) => n.y + n.height)) - y + 15
                    }
                    rx={12}
                    className="fill-primary/5 stroke-primary/40"
                    strokeWidth={2}
                  />
                  <text
                    x={x + 8}
                    y={y + 20}
                    className="fill-foreground"
                    fontSize={14}
                  >
                    {group.name}
                  </text>
                </g>
              );
            })}
            {notes.map(({ note, x, y, height: h }) => (
              <g key={note.id} opacity={note.excluded ? 0.5 : 1}>
                <rect
                  x={x}
                  y={y}
                  width={NOTE_WIDTH}
                  height={h}
                  rx={4}
                  fill={NOTE_COLOR_STYLES[note.color].backgroundColor}
                  className="stroke-border"
                  strokeWidth={2}
                />
                <foreignObject
                  x={x + 8}
                  y={y + 8}
                  width={NOTE_WIDTH - 16}
                  height={h - 16}
                >
                  <div
                    className="whitespace-pre-wrap break-words"
                    style={{
                      fontSize: note.fontSize,
                      color: NOTE_COLOR_STYLES[note.color].foregroundColor,
                    }}
                  >
                    {note.content}
                  </div>
                </foreignObject>
              </g>
            ))}
          </svg>
          <h3 className="font-semibold">{t("fullText")}</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {notes.map(({ note }) => (
              <li
                key={note.id}
                className="min-w-0 rounded-lg border bg-card p-4"
              >
                <p className="whitespace-pre-wrap leading-7 [overflow-wrap:anywhere]">
                  {note.content}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {board.decisions.some((d) => d.noteId === note.id) && (
                    <span className="rounded-full border px-2 py-1 font-semibold">
                      {t("adopted")}
                    </span>
                  )}
                  {note.excluded && (
                    <span className="rounded-full border px-2 py-1">
                      {t("excluded")}
                    </span>
                  )}
                  {board.groups
                    .filter((g) => g.noteIds.includes(note.id))
                    .map((g) => (
                      <span
                        key={g.id}
                        className="rounded-full border px-2 py-1 [overflow-wrap:anywhere]"
                      >
                        {t("group", { name: g.name })}
                      </span>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
