import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function MemberSelection({
  name,
  action,
  visibleStatus,
  children,
  className,
  describedBy,
  disabled = false,
  onSelect,
}: {
  name: string;
  /** 押すと名前の人に何をするか。読み上げ名に添えて、押す前に分かるようにする。 */
  action?: "remove";
  /** 名前の後ろに見えている文字（接続切れなど）。読み上げ名にも含め、見えている文字で音声操作できるようにする（WCAG 2.5.3）。括弧の中は照合で除かれるので、読点でつなぐ。 */
  visibleStatus?: string;
  children: ReactNode;
  className?: string;
  /** 押せる時は読み上げ名が中身を上書きするので、中身の補足（色見本など）を説明として添える。 */
  describedBy?: string;
  disabled?: boolean;
  onSelect?: () => void;
}) {
  const t = useTranslations("app.members");
  if (!onSelect) return <div className={className}>{children}</div>;
  const baseName = name || t("unnamed");
  const displayName = visibleStatus
    ? t("nameWithVisibleStatus", { name: baseName, status: visibleStatus })
    : baseName;
  return (
    <button
      type="button"
      aria-label={
        action === "remove"
          ? t("removeFromRoom", { name: displayName })
          : displayName
      }
      aria-describedby={describedBy}
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={(event) => {
        event.currentTarget.focus();
        onSelect();
      }}
      className={cn(
        "cursor-pointer rounded-lg text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}
