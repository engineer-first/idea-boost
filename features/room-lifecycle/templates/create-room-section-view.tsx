"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-creation";
import { RoomStartChoiceSchema } from "@/contracts/room-recipes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { clearHomeReturnState } from "@/lib/room-client/home-return-state";
import {
  readHomeThemeDraft,
  saveHomeThemeDraft,
} from "@/lib/room-client/home-theme-draft";
import {
  type PendingRoomStart,
  parseCustomRoomStart,
} from "@/lib/room-client/pending-room-recipe";
import { themesFrom } from "../logic/theme-examples";
import { useExampleRotation } from "../logic/use-example-rotation";
import { RoomEntryField } from "../molecules/room-entry-field";
import styles from "./room-entry-section.module.css";

export type CreateRoomSectionViewProps = {
  pending?: boolean;
  // 選んだ流れの見本も渡す。作った部屋の開始待ちで当てる。
  onSubmit?: (name: string, start: PendingRoomStart) => void;
  intentName?: string;
  message?: string;
  // 流れの見本を選ぶ欄。ルームの流れは room feature が持つので、画面（app/）が差し込む。
  // 欄の中の radio（name="recipe"）で選んだ見本を作成に渡す。
  recipePicker?: ReactNode;
  // これからすることとできあがりの例（付箋の絵）。作成の欄の下に横長で置く。
  sample?: ReactNode;
  // custom は「自分でカスタム」の画面。見出しは画面が持ち、組み立てる欄の後ろに作るボタンを置く。
  variant?: "home" | "custom";
  // テーマの例の始まりの番号。開くたびに替わるよう、画面（app/）が選ぶ。
  themeStart?: number;
};

// 入力だけをviewに持ち、作成・再試行はcontainerの同じ操作へ渡す。
export function CreateRoomSectionView({
  pending = false,
  onSubmit,
  intentName,
  message,
  recipePicker,
  sample,
  variant = "home",
  themeStart = 0,
}: CreateRoomSectionViewProps) {
  const t = useTranslations("app.createRoom");
  const custom = variant === "custom";
  const [input, setInput] = useState({ intentName, value: intentName ?? "" });
  // ホームでは書きかけのテーマを控え、「自分でカスタム」の画面で引き継ぐ。ホームへ戻ったときも
  // 欄に戻す（描画の後に読む）。
  const changeName = (value: string) => {
    setInput({ intentName, value });
    if (!custom) saveHomeThemeDraft(value);
  };
  useEffect(() => {
    const draft = readHomeThemeDraft();
    if (draft)
      setInput((current) =>
        current.value ? current : { ...current, value: draft },
      );
  }, []);
  const draft =
    input.intentName === intentName ? input.value : (intentName ?? "");
  const tooLong = draft.trim().length > ROOM_CREATION_NAME_MAX;
  const inputRef = useRef<HTMLInputElement>(null);
  // 一度でも欄に触れたら、書き始める人の邪魔をしないよう薄い字を替えない。
  const [touched, setTouched] = useState(false);
  const { step, fading } = useExampleRotation(
    !touched && !draft && !pending && !message,
  );
  const picker = recipePicker && (
    <fieldset disabled={pending} className={styles.recipe}>
      {recipePicker}
    </fieldset>
  );
  // 押せるテーマの例。押すと欄に入り、そのまま主ボタンで作れる。AI は呼ばない。
  const themes = themesFrom(themeStart);
  const examples = themes.chips.map((key) => ({
    key,
    text: t(`examples.items.${key}`),
  }));
  return (
    <Card
      className={styles.create}
      data-testid="home-create-room"
      data-variant={variant}
    >
      <div className={styles.createLayout}>
        <div className={styles.createMain}>
          {/* 一言の見出しは残す（2026-12-10 オーナーの差し戻し）。 */}
          {!custom && (
            <CardHeader className={styles.createHeader}>
              <h2>
                <span>{t("titleLead")}</span>
                {/* 英語は語の間に空白が要る。区切りの span の中の行末の空白は消えるので外に置く。 */}
                {t("titleGap")}
                <span>{t("titleRest")}</span>
              </h2>
            </CardHeader>
          )}
          <CardContent className={styles.createContent}>
            <form
              className="flex w-full flex-col gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                // 組み立てる欄の中の別のフォーム（Portal で出す 2軸の名前など）の送信は、React の
                // 木を伝ってここへ届く。このフォーム自身の送信だけで作る。
                if (event.target !== event.currentTarget) return;
                // 作るテーマとホームの開き方は控えから消し、次の組み立てやホームへ持ち越さない。
                saveHomeThemeDraft("");
                clearHomeReturnState();
                const form = new FormData(event.currentTarget);
                const name = String(form.get("name") ?? "");
                // 組み立てた流れの設定一式があればそれで、無ければ選んだ見本で作る。
                const start =
                  parseCustomRoomStart(form.get("setup")) ??
                  RoomStartChoiceSchema.catch("thorough").parse(
                    form.get("recipe"),
                  );
                if (!tooLong) onSubmit?.(name, start);
              }}
            >
              <RoomEntryField
                id="room-name"
                label={t("label")}
                // ホームは欄と作成のボタンを 1 行に並べるので、欄の名前は読み上げだけに残す。
                // 空の欄は「例：」で始まる薄い字で、入力済みに見えない。
                hideLabel={!custom}
                name="name"
                onChange={(event) => changeName(event.target.value)}
                error={
                  tooLong
                    ? t("tooLong", { max: ROOM_CREATION_NAME_MAX })
                    : undefined
                }
                disabled={pending}
                ref={inputRef}
                value={draft}
                placeholder={t(
                  `placeholders.${themes.placeholders[step % themes.placeholders.length]}`,
                )}
                data-fading={fading || undefined}
                onFocus={() => setTouched(true)}
                // 作成中と、作成に失敗した後（「もう一度試す」だけを出す）は、別の題を勧めない。
                hint={
                  !message &&
                  !pending && (
                    <fieldset
                      aria-label={t("examples.label")}
                      className={styles.examples}
                    >
                      <span aria-hidden className={styles.examplesLead}>
                        {t("examples.lead")}
                      </span>
                      {examples.map((example) => (
                        <button
                          key={example.key}
                          type="button"
                          className={styles.example}
                          disabled={pending}
                          onClick={() => {
                            changeName(example.text);
                            inputRef.current?.focus();
                            // どの例かを種類だけで数える。テーマの文は送らない。
                            void captureAnalyticsEvent("theme_example_used", {
                              example: example.key,
                            });
                          }}
                        >
                          {example.text}
                        </button>
                      ))}
                    </fieldset>
                  )
                }
              />
              {custom && picker}
              <Button
                type="submit"
                size="lg"
                className={styles.primaryAction}
                disabled={pending || tooLong}
                data-icon="inline-start"
              >
                <Plus data-icon="inline-start" aria-hidden />
                {pending
                  ? t("pending")
                  : message
                    ? t("retry")
                    : custom
                      ? t("submitCustom")
                      : t("submit")}
              </Button>
              {!custom && picker}
            </form>

            {message && (
              <p role="status" className="mt-3 text-base leading-relaxed">
                {message}
              </p>
            )}
          </CardContent>
        </div>
        {sample && <div className={styles.sample}>{sample}</div>}
      </div>
    </Card>
  );
}
