"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./writing-aid.module.css";

/**
 * 書くステップの補助。マイ付箋の書く欄のすぐ下に入口のボタンを 1 つ置き、押したときだけ面を開く。
 * 開閉も書きかけも本人の画面だけが持つ。閉じても書きかけを消さないよう、開いた後は隠すだけにする。
 */
export function WritingAid({
  name,
  icon,
  onOpen,
  children,
}: {
  name: string;
  icon: ReactNode;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("app.writingAid");
  const [state, setState] = useState<"unopened" | "open" | "closed">(
    "unopened",
  );
  const sheetRef = useRef<HTMLElement>(null);
  const entryRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state === "open") sheetRef.current?.focus({ preventScroll: true });
    if (state === "closed") entryRef.current?.focus({ preventScroll: true });
  }, [state]);
  return (
    <div className="flex justify-center">
      {state === "open" ? null : (
        <Button
          ref={entryRef}
          type="button"
          variant="outline"
          size="lg"
          className="rounded-full border-transparent px-4 text-sm font-bold max-sm:h-11"
          onClick={() => {
            setState("open");
            onOpen?.();
          }}
        >
          {icon}
          {name}
        </Button>
      )}
      {state === "unopened" ? null : (
        <section
          ref={sheetRef}
          aria-label={name}
          tabIndex={-1}
          hidden={state !== "open"}
          // ⌘/Ctrl＋Enter を、盤面の「空の付箋を足す」にせず、中の欄で受ける。
          data-board-native-control=""
          className={cn(
            styles.sheet,
            "relative w-full max-w-[1048px] rounded-xl bg-card px-3 py-3 outline-none sm:pr-14 sm:pl-4",
          )}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("close")}
            className="absolute top-3 right-3 max-sm:top-1.5 max-sm:right-1.5 max-sm:size-11"
            onClick={() => setState("closed")}
          >
            <X aria-hidden="true" />
          </Button>
          {/* 狭い画面は閉じるボタンだけの段ができるので、そこに名前を置く。 */}
          <p
            aria-hidden="true"
            className="mb-3 flex h-8 items-center text-sm font-bold sm:hidden"
          >
            {name}
          </p>
          {children}
        </section>
      )}
    </div>
  );
}
