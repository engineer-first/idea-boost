"use client";

import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { SAVED_ROOM_FLOW_NAME_MAX_LENGTH } from "@/contracts/saved-room-flows";
import styles from "./save-room-flow-field.module.css";

export type SaveRoomFlowResult = { ok: true } | { ok: false; error: string };

export type SaveRoomFlowFieldProps = {
  onSave: (name: string) => Promise<SaveRoomFlowResult>;
  // 今の設定一式を表す値。変わったら「残しました」を消す（今の設定が残っているように見せない）。
  setupKey: string;
};

// 組み立てた流れに名前をつけて残す。ルームを作るフォームの中に置くので、自分の form を持たず、
// 入力に name を付けない（作成にテーマとして送らない）。Enter でもルームは作らずに残す。
export function SaveRoomFlowField({
  onSave,
  setupKey,
}: SaveRoomFlowFieldProps) {
  const t = useTranslations("app.homeFlow.save");
  const id = useId();
  const errorId = `${id}-error`;
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const canSave = !pending && name.trim().length > 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 設定が変わったときだけ知らせを消す
  useEffect(() => setSaved(undefined), [setupKey]);

  async function save() {
    if (!canSave) return;
    const trimmed = name.trim();
    setPending(true);
    setError(undefined);
    setSaved(undefined);
    try {
      const result = await onSave(trimmed);
      if (result.ok) {
        setSaved(trimmed);
        setName("");
      } else setError(result.error);
    } catch {
      setError(t("failed"));
    } finally {
      setPending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void save();
  }

  return (
    <div className={styles.save}>
      <label htmlFor={id} className={styles.label}>
        {t("label")}
      </label>
      <div className={styles.row}>
        <Input
          id={id}
          value={name}
          maxLength={SAVED_ROOM_FLOW_NAME_MAX_LENGTH}
          placeholder={t("placeholder")}
          autoComplete="off"
          className="h-11 text-base"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError(undefined);
          }}
          onKeyDown={onKeyDown}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 px-4 text-base"
          disabled={!canSave}
          aria-busy={pending || undefined}
          onClick={() => void save()}
        >
          {pending && <Spinner />}
          {t("submit")}
        </Button>
      </div>
      {/* 残したことの知らせは、読み上げの領域を常に置いて文だけを入れ替える。残せなかった理由は欄の説明として出す。 */}
      <p role="status" className={styles.saved}>
        {saved ? t("saved", { name: saved }) : ""}
      </p>
      {error && (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
