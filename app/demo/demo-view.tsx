import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  CreateDemoRoomSection,
  CreateSoloDemoSection,
} from "@/features/room-lifecycle";

function DemoHeading() {
  const t = useTranslations("app.demoRoom");
  return (
    <header className="flex flex-col gap-1">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-base text-muted-foreground">{t("pick")}</p>
    </header>
  );
}

function DemoFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-8">
      {children}
    </div>
  );
}

export function DemoView({ currentUserId }: { currentUserId: string }) {
  return (
    <DemoFrame>
      <DemoHeading />
      <CreateDemoRoomSection currentUserId={currentUserId} />
    </DemoFrame>
  );
}

// 動画から来た人の「1人でデモを見る」。押して来た人には、見出しもテーマも出さずに始める。
export function SoloDemoView({ currentUserId }: { currentUserId?: string }) {
  return (
    <DemoFrame>
      <CreateSoloDemoSection
        currentUserId={currentUserId}
        heading={<DemoHeading />}
      />
    </DemoFrame>
  );
}
