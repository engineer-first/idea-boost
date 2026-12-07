"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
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
};

// 入力だけをviewに持ち、作成・再試行はcontainerの同じ操作へ渡す。
export function CreateRoomSectionView({
  pending = false,
  onSubmit,
  intentName,
  message,
  recipePicker,
}: CreateRoomSectionViewProps) {
  const t = useTranslations("app.createRoom");
  const [input, setInput] = useState({ intentName, value: intentName ?? "" });
  const draft =
    input.intentName === intentName ? input.value : (intentName ?? "");
  const tooLong = draft.trim().length > ROOM_CREATION_NAME_MAX;
  return (
    <Card className={styles.create} data-testid="home-create-room">
      <div className={styles.createLayout}>
        <CardHeader className={styles.createHeader}>
          <h2>{t("title")}</h2>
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
              defaultValue={intentName}
              key={intentName ?? "new"}
              placeholder={t("placeholder")}
            />
            <div className={styles.actions}>
              {recipePicker && (
                <fieldset disabled={pending} className={styles.recipe}>
                  {recipePicker}
                </fieldset>
              )}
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
            </div>
          </form>

          {message && (
            <p role="status" className="mt-3 text-base leading-relaxed">
              {message}
            </p>
          )}
        </CardContent>
      </div>
    </Card>
  );
}
