import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { StatusNotes } from "@/components/ui/status-notes";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";

export type RoomConnectionNoticeViewProps = {
  status: RoomScreenConnectionStatus;
  className?: string;
  testId?: string;
  returnHref?: string;
  /** card：盤面の上に浮かべる札。待ちの画面と同じ 3 枚の付箋を頭に置く。 */
  look?: "inline" | "card";
};
// 待てば戻る接続はスピナーと一語だけで示し、利用者が動く必要がある停止だけ操作を出す。
export function RoomConnectionNoticeView({
  status,
  className,
  testId,
  returnHref,
  look = "inline",
}: RoomConnectionNoticeViewProps) {
  const t = useTranslations("app.connection");
  if (status === "open") return null;
  const stopped = status === "auth-required" || status === "unavailable";
  const message = {
    connecting: t("connecting"),
    reconnecting: t("reconnecting"),
    closed: t("reconnecting"),
    "auth-required": t("disconnected"),
    unavailable: t("unavailable"),
  }[status];
  const action = stopped ? (
    <a href={status === "auth-required" ? (returnHref ?? "") : "/home"}>
      {status === "auth-required" ? t("reload") : t("home")}
    </a>
  ) : null;
  return (
    <div
      role="status"
      data-testid={testId}
      data-connection-stopped={stopped ? "true" : undefined}
      data-board-fit-edge={
        testId === "board-connection-status" ? "top" : undefined
      }
      className={className}
    >
      {look === "card" ? (
        <>
          {/* 待ちは順に濃くなる 3 枚、止まったら真ん中が空いた形。動きを減らす設定でも見分けられる。 */}
          <StatusNotes kind={stopped ? "missing" : "waiting"} size="small" />
          <p
            // 狭い PC 幅で押す物があるときは、文を 1 行ぶん確保して、押す物を次の行へ送る。
            className={`min-w-0 flex-1 text-base font-bold text-foreground ${action ? "min-[640px]:max-[1099px]:basis-32" : ""}`}
          >
            {message}
          </p>
          {action ? (
            // 盤面に出る知らせの中で、濃い面のボタンはここだけにする。
            <Button
              asChild
              className="ml-auto h-11 shrink-0 rounded-full bg-foreground px-3.5 text-base font-bold text-background hover:bg-foreground/85 min-[640px]:px-5"
            >
              {action}
            </Button>
          ) : null}
        </>
      ) : stopped ? (
        <div className="flex flex-col items-start gap-1">
          <p className="font-semibold">{message}</p>
          <Button asChild variant="outline" size="sm" className="min-h-11">
            {action}
          </Button>
        </div>
      ) : (
        <p className="flex items-center gap-1.5">
          <Spinner />
          {message}
        </p>
      )}
    </div>
  );
}
