import { useTranslations } from "next-intl";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import type { PresenterViewStatusKind } from "../logic/presenter-view-status";

export type PresenterViewStatusProps = {
  kind: PresenterViewStatusKind;
  presenterName?: string | null;
  presenterColor?: NoteColor | null;
  onFollow?: () => void;
  onUnfollow?: () => void;
};

/** 発表者の画面を追う・外れるための帯。どれを出すかは presenterViewStatusOf が決める。 */
export function PresenterViewStatus({
  kind,
  presenterName,
  presenterColor,
  onFollow,
  onUnfollow,
}: PresenterViewStatusProps) {
  const t = useTranslations("app.boardFlow");
  const accentColor = presenterColor
    ? NOTE_COLOR_STYLES[presenterColor].accentColor
    : undefined;
  if (kind === "return")
    return (
      <button
        type="button"
        className="pointer-events-auto h-10 rounded-lg border bg-background px-3 text-sm font-medium shadow-tool hover:bg-muted"
        onClick={onFollow}
      >
        {t("returnToPresentation")}
      </button>
    );
  if (kind === "follow")
    return (
      <button
        type="button"
        className="pointer-events-auto rounded-lg border bg-background px-3 py-2 text-sm font-medium shadow-tool hover:bg-muted"
        style={{ borderColor: accentColor }}
        onClick={onFollow}
      >
        {t("followPresenter")}
      </button>
    );
  return (
    <div
      role={kind === "followed" ? "status" : undefined}
      className="pointer-events-auto flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-tool"
      style={{ borderColor: accentColor }}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: accentColor }}
      />
      {kind === "followed" ? (
        <span>{t("followingView")}</span>
      ) : (
        <>
          <span className="whitespace-nowrap">
            {t("followingPresenter", { name: presenterName ?? "" })}
          </span>
          <button
            type="button"
            className="whitespace-nowrap rounded-lg px-2 py-1 hover:bg-muted"
            onClick={onUnfollow}
          >
            {t("stopFollowing")}
          </button>
        </>
      )}
    </div>
  );
}
