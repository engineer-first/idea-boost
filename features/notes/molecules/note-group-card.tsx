"use client";

import { Lock, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RenderGroup } from "@/contracts/grouping";

export type NoteGroupCardProps = {
  group: RenderGroup;
  name: string;
  canGroupNote: boolean;
  /** グループを変えない間。細い実線を出し、名前に錠を付ける。 */
  locked?: boolean;
  /** 検索中の見せ方。見ている当たりは枠で囲み、当たりでないグループは薄くする。 */
  searchState?: "current" | "dimmed";
  onUpdateName: (name: string) => void;
};

function getHashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

export function NoteGroupCard({
  group,
  name,
  canGroupNote,
  locked = false,
  searchState,
  onUpdateName,
}: NoteGroupCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [localName, setLocalName] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setLocalName(name);
    }
  }, [name, isEditing]);

  useEffect(() => {
    if (!canGroupNote && isEditing) {
      setIsEditing(false);
      setLocalName(name);
    }
  }, [canGroupNote, isEditing, name]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
    }
  }, [isEditing]);

  const handleSubmit = () => {
    setIsEditing(false);

    if (!canGroupNote) {
      setLocalName(name);
      return;
    }

    const trimmed = localName.trim();
    if (trimmed && trimmed !== name) {
      onUpdateName(trimmed);
    } else {
      setLocalName(name);
    }
  };

  // 同時グループの色被りを防ぐため contracts/grouping で計算された等分 hue を優先し、無い場合はフォールバック
  const colorSeed =
    group.persistentGroupId || group.representativeNoteId || group.id;
  const hash = getHashCode(colorSeed);
  const hue = group.hue !== undefined ? group.hue : hash % 360;

  return (
    <div
      data-testid="note-group-card"
      data-canvas-background="true"
      data-locked={locked ? "true" : undefined}
      // 線は引かず、グループの色の薄い地だけでまとまりを見せる。線は固定した印にだけ使う。
      className="pointer-events-none absolute rounded-[20px] border-[1.5px] border-transparent bg-[hsl(var(--group-hue)_70%_45%/0.1)] transition-all duration-200 ease-out data-[locked=true]:border-[hsl(var(--group-hue)_55%_45%/0.55)] data-[search=dimmed]:opacity-25 data-[search=current]:outline-4 data-[search=current]:outline-offset-4 data-[search=current]:outline-state-focus data-[search=current]:outline-solid motion-reduce:transition-none"
      data-search={searchState}
      style={{
        left: group.x,
        top: group.y,
        width: group.width,
        height: group.height,
        // CSSカスタムプロパティを渡す
        ["--group-hue" as string]: `${hue}`,
      }}
    >
      {name !== "" && (
        // 盤面の点が字に重ならないよう、名前の幅だけ盤面と同じ色を薄く敷く。
        // 位置・幅・高さを変えたら、採用のはんこの重なりの判定（decided-note-placement.ts の groupNameLabelRect）も見直す。
        <div
          data-testid="group-name-container"
          data-board-native-control="true"
          className="pointer-events-auto absolute bottom-full left-1 w-fit max-w-[calc(100%-0.5rem)]"
        >
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              data-testid="group-name-input"
              value={localName}
              maxLength={50}
              onChange={(e) => setLocalName(e.target.value)}
              onBlur={handleSubmit}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter") {
                  handleSubmit();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsEditing(false);
                  setLocalName(name);
                }
              }}
              className="w-48 max-w-full rounded-lg bg-background px-2 py-0.5 text-lg font-extrabold text-[hsl(var(--group-hue),75%,25%)] outline-2 outline-offset-1 outline-primary outline-solid"
            />
          ) : canGroupNote ? (
            <button
              type="button"
              className="group flex max-w-full cursor-pointer items-start gap-1 rounded-lg bg-background/85 px-2 py-0.5 text-left text-lg font-extrabold text-[hsl(var(--group-hue),75%,25%)] transition-colors duration-[180ms] outline-none select-none hover:bg-[color-mix(in_oklab,var(--background),hsl(var(--group-hue)_70%_45%)_14%)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary focus-visible:outline-solid motion-reduce:transition-none"
              onClick={() => setIsEditing(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsEditing(true);
                }
              }}
            >
              <span
                data-testid="group-name-display"
                className="line-clamp-2 min-w-0 flex-1 break-words text-lg font-extrabold text-[hsl(var(--group-hue),75%,25%)]"
              >
                {name}
              </span>
              <Pencil
                aria-hidden="true"
                data-testid="group-name-pencil"
                className="mt-1 size-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </button>
          ) : (
            <div className="flex max-w-full items-start gap-1 rounded-lg bg-background/85 px-2 py-0.5 text-lg font-extrabold text-[hsl(var(--group-hue),75%,25%)] select-none">
              <span
                data-testid="group-name-display"
                className="line-clamp-2 min-w-0 flex-1 break-words text-lg font-extrabold text-[hsl(var(--group-hue),75%,25%)]"
              >
                {name}
              </span>
              {locked ? (
                <Lock
                  aria-hidden="true"
                  data-testid="group-name-lock"
                  className="mt-1.5 size-3.5 shrink-0 opacity-70"
                />
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
