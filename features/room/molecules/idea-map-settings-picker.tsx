"use client";

import { Check, ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  IDEA_MAP_AXIS_LABEL_MAX_LENGTH,
  type IdeaMapBackground,
  IdeaMapBackgroundSchema,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import {
  getIdeaMapAxisPresets,
  matchIdeaMapAxisPreset,
  resolveIdeaMapAxisLabels,
} from "../logic/idea-map-axis";
import styles from "./idea-map-settings-picker.module.css";

// 開始待ちの全体の流れで、2軸評価のステップの下に置く入口。押すと、軸の組み合わせと
// 背景の型を選べる。文字は軸の名前と短いラベルだけにし、背景は小さな見本で見せる。

export type IdeaMapSettingsPickerProps = {
  settings: IdeaMapSettings;
  onChange: (settings: IdeaMapSettings) => void;
  disabled?: boolean;
};

const BACKGROUNDS = IdeaMapBackgroundSchema.options;

export function IdeaMapSettingsPicker({
  settings,
  onChange,
  disabled = false,
}: IdeaMapSettingsPickerProps) {
  const locale = useLocale() === "en" ? "en" : "ja";
  const t = useTranslations("app.ideaMapSettings");
  const presets = getIdeaMapAxisPresets(locale);
  const selected = matchIdeaMapAxisPreset(settings);
  const current = resolveIdeaMapAxisLabels(settings, locale);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState({ y: "", x: "" });
  const name = useId();
  const custom = writing || selected === "custom";
  const trimmed = { y: draft.y.trim(), x: draft.x.trim() };
  const canApply = trimmed.y.length > 0 && trimmed.x.length > 0;
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        setWriting(false);
        setDraft(
          selected === "custom" && settings.axisLabels
            ? { ...settings.axisLabels }
            : { y: "", x: "" },
        );
      }}
    >
      <PopoverTrigger
        className={styles.trigger}
        disabled={disabled}
        aria-label={t("open", { y: current.y, x: current.x })}
        data-testid="idea-map-settings-trigger"
      >
        <span aria-hidden="true" className={styles.axisMark}>
          ↑
        </span>
        <span className={styles.axisName}>{current.y}</span>
        <span aria-hidden="true" className={styles.times}>
          ×
        </span>
        <span aria-hidden="true" className={styles.axisMark}>
          →
        </span>
        <span className={styles.axisName}>{current.x}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
      </PopoverTrigger>
      <PopoverContent align="start" className={styles.panel}>
        <fieldset className={styles.group}>
          <legend className={styles.legend}>{t("axes")}</legend>
          {presets.map((preset) => (
            <label
              key={preset.id}
              className={styles.option}
              data-checked={!custom && selected === preset.id}
            >
              <input
                type="radio"
                name={`${name}-axes`}
                className="sr-only"
                checked={!custom && selected === preset.id}
                onChange={() => {
                  setWriting(false);
                  onChange({ ...settings, axisLabels: preset.axisLabels });
                }}
              />
              <span className={styles.optionText}>
                <span aria-hidden="true" className={styles.axisMark}>
                  ↑
                </span>
                {preset.y}
                <span aria-hidden="true" className={styles.times}>
                  ×
                </span>
                <span aria-hidden="true" className={styles.axisMark}>
                  →
                </span>
                {preset.x}
              </span>
              <Check aria-hidden="true" className={styles.check} />
            </label>
          ))}
          <label className={styles.option} data-checked={custom}>
            <input
              type="radio"
              name={`${name}-axes`}
              className="sr-only"
              checked={custom}
              onChange={() => setWriting(true)}
            />
            <span className={styles.optionText}>{t("custom")}</span>
            <Check aria-hidden="true" className={styles.check} />
          </label>
          {custom ? (
            <form
              className={styles.customForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!canApply) return;
                onChange({ ...settings, axisLabels: trimmed });
              }}
            >
              <input
                aria-label={t("yAxis")}
                placeholder={t("yAxis")}
                className={styles.input}
                maxLength={IDEA_MAP_AXIS_LABEL_MAX_LENGTH}
                value={draft.y}
                onChange={(event) =>
                  setDraft({ ...draft, y: event.currentTarget.value })
                }
              />
              <input
                aria-label={t("xAxis")}
                placeholder={t("xAxis")}
                className={styles.input}
                maxLength={IDEA_MAP_AXIS_LABEL_MAX_LENGTH}
                value={draft.x}
                onChange={(event) =>
                  setDraft({ ...draft, x: event.currentTarget.value })
                }
              />
              <button
                type="submit"
                className={styles.apply}
                disabled={!canApply}
              >
                {t("apply")}
              </button>
            </form>
          ) : null}
        </fieldset>
        <fieldset className={styles.group}>
          <legend className={styles.legend}>{t("background")}</legend>
          <div className={styles.backgrounds}>
            {BACKGROUNDS.map((background) => (
              <label
                key={background}
                className={styles.backgroundOption}
                data-checked={settings.background === background}
              >
                <input
                  type="radio"
                  name={`${name}-background`}
                  className="sr-only"
                  checked={settings.background === background}
                  onChange={() => onChange({ ...settings, background })}
                />
                <BackgroundSample background={background} />
                <span>{t(background)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}

function BackgroundSample({ background }: { background: IdeaMapBackground }) {
  return (
    <span
      aria-hidden="true"
      className={styles.sample}
      data-background={background}
    />
  );
}
