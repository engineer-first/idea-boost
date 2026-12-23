"use client";

import { House } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createContext, useContext } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";

/** 左上の角にホームへの道を出すか。成果の盤面だけで真にする（ステップの画面・ふつうのフリーボードには出さない）。 */
export const BoardHomeContext = createContext(false);

/** 退出せずにホームへ戻る。成果とルームへの参加はそのまま残る。 */
export function BoardHomeCorner({ className }: { className?: string }) {
  const t = useTranslations("app.roomMissing");
  if (!useContext(BoardHomeContext)) return null;
  return (
    <Hint label={t("home")}>
      <Button asChild variant="ghost" size="icon" className={className}>
        <Link href="/home" aria-label={t("home")} data-board-home="">
          <House aria-hidden="true" />
        </Link>
      </Button>
    </Hint>
  );
}
