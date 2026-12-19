import { useTranslations } from "next-intl";
import { CreateDemoRoomSection } from "@/features/room-lifecycle";

export function DemoView({ currentUserId }: { currentUserId: string }) {
  const t = useTranslations("app.demoRoom");
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-base text-muted-foreground">{t("pick")}</p>
      </header>
      <CreateDemoRoomSection currentUserId={currentUserId} />
    </div>
  );
}
