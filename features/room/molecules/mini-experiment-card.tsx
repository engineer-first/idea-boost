"use client";

import { FilePenLine } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  type Experiment,
  type ExperimentMethod,
  ExperimentMethodSchema,
  FOLLOW_THROUGH_DRAFT_MAX,
  type FollowThroughResponse,
  type FollowThroughSection,
} from "@/contracts/outcome-follow-through";
import {
  DEFAULT_EXPERIMENT_METHOD,
  draftExperiment,
} from "../logic/follow-through-tools";
import { useFollowThroughDraft } from "../logic/use-follow-through-draft";
import {
  Card,
  CardFeedback,
  CardForm,
  type FollowThroughFeedback,
  pillClass,
  TextField,
} from "./follow-through-card";

export type MiniExperimentCardProps = {
  experiment: Experiment;
  /** 下書きに入れる、仮説と決まった内容。 */
  data: Pick<FollowThroughResponse, "plan" | "source">;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onSave: (experiment: Experiment) => void;
  onDrafted: (method: ExperimentMethod) => void;
};

/**
 * 24 時間ミニ実験のメニュー（Pretotyping・Sprint の 5 人テスト）。
 * 試し方を選ぶと、手書きの雛形を下書きに入れる。AI は使わない。
 */
export function MiniExperimentCard({
  experiment,
  data,
  saving,
  feedback,
  onSave,
  onDrafted,
}: MiniExperimentCardProps) {
  const t = useTranslations("app.followThrough.experiment");
  const locale = useLocale() === "en" ? "en" : "ja";
  // 試し方が未保存なら「5 人に聞く」を選んでおく。触っていなければ書きかけとは見なさない。
  const { draft, dirty, stale, setDraft, reset } = useFollowThroughDraft(
    experiment,
    (value) => ({
      ...value,
      method: value.method ?? DEFAULT_EXPERIMENT_METHOD,
    }),
  );
  const name = useId();
  const method = draft.method ?? DEFAULT_EXPERIMENT_METHOD;
  return (
    <Card title={t("title")} description={t("description")}>
      <CardForm dirty={dirty} saving={saving} onSubmit={() => onSave(draft)}>
        <fieldset>
          <legend className="text-sm font-semibold">{t("method")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {ExperimentMethodSchema.options.map((value) => (
              <label key={value} className={pillClass}>
                <input
                  type="radio"
                  className="sr-only"
                  name={name}
                  value={value}
                  checked={method === value}
                  onChange={() => setDraft({ ...draft, method: value })}
                />
                {t(`methods.${value}`)}
                {value === DEFAULT_EXPERIMENT_METHOD ? (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {t("recommended")}
                  </span>
                ) : null}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-11 whitespace-normal py-2"
            onClick={() => {
              setDraft({
                ...draft,
                method,
                draft: draftExperiment(method, data, locale),
              });
              onDrafted(method);
            }}
          >
            <FilePenLine aria-hidden="true" />
            {draft.draft.trim() ? t("replaceDraft") : t("makeDraft")}
          </Button>
          <p className="mt-1 text-sm text-muted-foreground">{t("draftNote")}</p>
        </div>
        <TextField
          multiline
          rows={10}
          label={t("draft")}
          value={draft.draft}
          max={FOLLOW_THROUGH_DRAFT_MAX}
          onChange={(value) => setDraft({ ...draft, draft: value })}
        />
      </CardForm>
      <CardFeedback
        section="experiment"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
      />
    </Card>
  );
}
