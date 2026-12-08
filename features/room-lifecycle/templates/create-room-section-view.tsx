"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-creation";
import {
  type RoomStartChoice,
  RoomStartChoiceSchema,
} from "@/contracts/room-recipes";
import { RoomEntryField } from "../molecules/room-entry-field";
import styles from "./room-entry-section.module.css";

export type CreateRoomSectionViewProps = {
  pending?: boolean;
  // 選んだ流れの見本も渡す。作った部屋の開始待ちで当てる。
  onSubmit?: (name: string, recipeId: RoomStartChoice) => void;
  intentName?: string;
  message?: string;
  // 流れの見本を選ぶ欄。ルームの流れは room feature が持つので、画面（app/）が差し込む。
  // 欄の中の radio（name="recipe"）で選んだ見本を作成に渡す。
  recipePicker?: ReactNode;
  // これからすることとできあがりの例（付箋の絵）。作成の欄の右に置く。狭い幅では作成の欄の下。
  sample?: ReactNode;
};

// 学校・ハッカソン・チームの課題など、Idea Boost を使う場面の題。実在の会社名や人名は使わない。
// 広い画面で 1 行に収まる長さにし、入力欄の下の余白から主ボタンを押し下げない。
const EXAMPLE_KEYS = ["festival", "hackathon", "team"] as const;

// 入力だけをviewに持ち、作成・再試行はcontainerの同じ操作へ渡す。
export function CreateRoomSectionView({
  pending = false,
  onSubmit,
  intentName,
  message,
  recipePicker,
  sample,
}: CreateRoomSectionViewProps) {
  const t = useTranslations("app.createRoom");
  const [input, setInput] = useState({ intentName, value: intentName ?? "" });
  const draft =
    input.intentName === intentName ? input.value : (intentName ?? "");
  const tooLong = draft.trim().length > ROOM_CREATION_NAME_MAX;
  const inputRef = useRef<HTMLInputElement>(null);
  // 押せるテーマの例。押すと欄に入り、そのまま主ボタンで作れる。AI は呼ばない。
  const examples = EXAMPLE_KEYS.map((key) => t(`examples.items.${key}`));
  return (
    <Card className={styles.create} data-testid="home-create-room">
      <div className={styles.createLayout}>
        <div className={styles.createMain}>
          <CardHeader className={styles.createHeader}>
            <h2>
              <span>{t("titleLead")}</span>
              {/* 英語は語の間に空白が要る。区切りの span の中の行末の空白は消えるので外に置く。 */}
              {t("titleGap")}
              <span>{t("titleRest")}</span>
            </h2>
            <p className={styles.lead}>{t("lead")}</p>
          </CardHeader>
          <CardContent className={styles.createContent}>
            <form
              className="flex w-full flex-col gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const name = String(form.get("name") ?? "");
                const recipe = RoomStartChoiceSchema.catch("thorough").parse(
                  form.get("recipe"),
                );
                if (!tooLong) onSubmit?.(name, recipe);
              }}
            >
              <RoomEntryField
                id="room-name"
                label={t("label")}
                name="name"
                onChange={(event) =>
                  setInput({ intentName, value: event.target.value })
                }
                error={
                  tooLong
                    ? t("tooLong", { max: ROOM_CREATION_NAME_MAX })
                    : undefined
                }
                disabled={pending}
                ref={inputRef}
                value={draft}
                placeholder={t("placeholder")}
                // 作成中と、作成に失敗した後（「もう一度試す」だけを出す）は、別の題を勧めない。
                hint={
                  !message &&
                  !pending && (
                    <div
                      role="group"
                      aria-label={t("examples.label")}
                      className={styles.examples}
                    >
                      <span aria-hidden className={styles.examplesLead}>
                        {t("examples.lead")}
                      </span>
                      {examples.map((example) => (
                        <button
                          key={example}
                          type="button"
                          className={styles.example}
                          disabled={pending}
                          onClick={() => {
                            setInput({ intentName, value: example });
                            inputRef.current?.focus();
                          }}
                        >
                          {example}
                        </button>
                      ))}
                    </div>
                  )
                }
              />
              <Button
                type="submit"
                size="lg"
                className={styles.primaryAction}
                disabled={pending || tooLong}
                data-icon="inline-start"
              >
                <Plus data-icon="inline-start" aria-hidden />
                {pending ? t("pending") : message ? t("retry") : t("submit")}
              </Button>
              {recipePicker && (
                <fieldset disabled={pending} className={styles.recipe}>
                  {recipePicker}
                </fieldset>
              )}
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
