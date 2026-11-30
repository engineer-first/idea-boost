"use client";

import { CalendarPlus, Check, Link2, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type CheckIn,
  FOLLOW_THROUGH_NOTE_MAX,
  FOLLOW_THROUGH_OWNER_MAX,
  FOLLOW_THROUGH_STEPS_MAX,
  FOLLOW_THROUGH_TEXT_MAX,
  type FollowThroughResponse,
  type FollowThroughSection,
  type FollowThroughSource,
  type FollowThroughUpdate,
  type Hypothesis,
  type LearningCard,
  type LearningDecision,
  type NextStep,
  NextStepStatusSchema,
  type TestCard,
  TestMethodSchema,
} from "@/contracts/outcome-follow-through";
import { draftHypothesis, formatHypothesis } from "../logic/follow-through";

/** 版は container が付ける。view は区画と値だけを返す。 */
export type FollowThroughEdit = FollowThroughUpdate extends infer Update
  ? Update extends FollowThroughUpdate
    ? Omit<Update, "revision">
    : never
  : never;
export type FollowThroughCopyStatus = "idle" | "success" | "failed";

export type OutcomeFollowThroughViewProps = {
  data: FollowThroughResponse | null;
  loading: boolean;
  /** data が無いときは読込の失敗、あるときは保存の失敗。 */
  error: string | null;
  /** ほかの参加者の保存と重なり、最新を読み込んだときの知らせ。 */
  notice: string | null;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  /** カレンダーのリンクから戻ってきたとき。 */
  returned: boolean;
  returnUrl: string;
  defaultCheckInDate: string;
  checkInCopy: FollowThroughCopyStatus;
  onRetry: () => void;
  onSave: (edit: FollowThroughEdit) => void;
  onDownloadIcs: (checkIn: CheckIn) => void;
  onCopyLink: () => void;
};

const fieldClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const cardClass = "rounded-lg border border-border bg-card p-4 sm:p-6";
const pillClass =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 text-base has-checked:border-primary has-checked:bg-primary-soft has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring";

function formatDue(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    month: locale === "en" ? "short" : "long",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  max = FOLLOW_THROUGH_TEXT_MAX,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  max?: number;
  multiline?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className={`${fieldClass} min-h-24`}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          className={fieldClass}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

function SaveRow({
  section,
  saving,
  saved,
  dirty,
  onSave,
}: {
  section: FollowThroughSection;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  dirty: boolean;
  onSave: () => void;
}) {
  const t = useTranslations("app.followThrough");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="submit"
        className="min-h-11"
        disabled={saving !== null || !dirty}
        onClick={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        {saving === section ? t("saving") : t("save")}
      </Button>
      {saved === section && !dirty ? (
        <span
          role="status"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground"
        >
          <Check aria-hidden="true" className="size-4" />
          {t("saved")}
        </span>
      ) : null}
    </div>
  );
}

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cardClass}>
      <h3 id={id} className="text-base font-bold">
        {title}
      </h3>
      {description ? (
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function StepsCard({
  steps,
  saving,
  saved,
  defaultDate,
  onSave,
}: {
  steps: NextStep[];
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  defaultDate: string;
  onSave: (steps: NextStep[]) => void;
}) {
  const t = useTranslations("app.followThrough.steps");
  const common = useTranslations("app.followThrough");
  const locale = useLocale();
  const [owner, setOwner] = useState("");
  const [action, setAction] = useState("");
  const [due, setDue] = useState(defaultDate);
  const dueId = useId();
  const full = steps.length >= FOLLOW_THROUGH_STEPS_MAX;
  const canAdd = owner.trim() !== "" && action.trim() !== "" && !full;
  return (
    <Card title={t("title")}>
      {steps.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-base leading-7">
          {t("empty")}
        </p>
      ) : (
        <ul className="space-y-3">
          {steps.map((step) => (
            <li
              key={step.id}
              className="space-y-3 rounded-lg border border-border p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p
                  className={`min-w-0 text-base leading-7 ${step.status === "dropped" ? "text-muted-foreground line-through" : ""}`}
                >
                  {step.due
                    ? t("intention", {
                        date: formatDue(step.due, locale),
                        owner: step.owner,
                        action: step.action,
                      })
                    : t("intentionNoDate", {
                        owner: step.owner,
                        action: step.action,
                      })}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={t("remove", { action: step.action })}
                  disabled={saving !== null}
                  onClick={() =>
                    onSave(steps.filter((item) => item.id !== step.id))
                  }
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
              <fieldset>
                <legend className="sr-only">
                  {t("statusLabel", { action: step.action })}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {NextStepStatusSchema.options.map((status) => (
                    <label key={status} className={pillClass}>
                      <input
                        type="radio"
                        className="sr-only"
                        name={`status-${step.id}`}
                        value={status}
                        checked={step.status === status}
                        disabled={saving !== null}
                        onChange={() =>
                          onSave(
                            steps.map((item) =>
                              item.id === step.id ? { ...item, status } : item,
                            ),
                          )
                        }
                      />
                      {t(`status.${status}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,11rem)_minmax(0,1fr)]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canAdd || saving !== null) return;
          onSave([
            ...steps,
            {
              id: crypto.randomUUID(),
              owner: owner.trim(),
              action: action.trim(),
              due: due || null,
              status: "planned",
            },
          ]);
        }}
      >
        <TextField
          label={t("owner")}
          value={owner}
          onChange={setOwner}
          placeholder={t("ownerPlaceholder")}
          max={FOLLOW_THROUGH_OWNER_MAX}
        />
        <div className="min-w-0 space-y-1">
          <label htmlFor={dueId} className="block text-sm font-semibold">
            {t("due")}
          </label>
          <input
            id={dueId}
            type="date"
            className={fieldClass}
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
        </div>
        <TextField
          label={t("action")}
          value={action}
          onChange={setAction}
          placeholder={t("actionPlaceholder")}
        />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Button
            type="submit"
            variant="outline"
            className="min-h-11"
            disabled={!canAdd || saving !== null}
          >
            <Plus aria-hidden="true" />
            {t("add")}
          </Button>
          {full ? (
            <span className="text-sm text-muted-foreground">
              {t("full", { max: FOLLOW_THROUGH_STEPS_MAX })}
            </span>
          ) : null}
          {saved === "steps" && saving === null ? (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground"
            >
              <Check aria-hidden="true" className="size-4" />
              {common("saved")}
            </span>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

function HypothesisCard({
  hypothesis,
  source,
  saving,
  saved,
  onSave,
}: {
  hypothesis: Hypothesis;
  source: FollowThroughSource;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  onSave: (hypothesis: Hypothesis) => void;
}) {
  const t = useTranslations("app.followThrough.hypothesis");
  const locale = useLocale() === "en" ? "en" : "ja";
  const [draft, setDraft] = useState(hypothesis);
  const dirty = JSON.stringify(draft) !== JSON.stringify(hypothesis);
  const fields = [
    "who",
    "problem",
    "method",
    "alternative",
    "difference",
  ] as const;
  const suggestion = draftHypothesis(source);
  const canDraft = fields.some((key) => !draft[key].trim() && suggestion[key]);
  return (
    <Card title={t("title")} description={t("description")}>
      <div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!canDraft}
          onClick={() =>
            setDraft(
              (current) =>
                Object.fromEntries(
                  fields.map((key) => [
                    key,
                    current[key].trim() ? current[key] : suggestion[key],
                  ]),
                ) as Hypothesis,
            )
          }
        >
          {t("draft")}
        </Button>
        <p className="mt-1 text-sm text-muted-foreground">{t("draftNote")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((key) => (
          <TextField
            key={key}
            label={t(key)}
            value={draft[key]}
            onChange={(value) =>
              setDraft((current) => ({ ...current, [key]: value }))
            }
          />
        ))}
      </div>
      <figure className="rounded-lg bg-muted px-4 py-3">
        <figcaption className="text-sm font-semibold text-muted-foreground">
          {t("preview")}
        </figcaption>
        <p className="mt-1 text-base leading-7">
          {formatHypothesis(draft, locale)}
        </p>
      </figure>
      <SaveRow
        section="hypothesis"
        saving={saving}
        saved={saved}
        dirty={dirty}
        onSave={() => onSave(draft)}
      />
    </Card>
  );
}

function TestCardForm({
  card,
  saving,
  saved,
  onSave,
}: {
  card: TestCard;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  onSave: (card: TestCard) => void;
}) {
  const t = useTranslations("app.followThrough.testCard");
  const [draft, setDraft] = useState(card);
  const dirty = JSON.stringify(draft) !== JSON.stringify(card);
  return (
    <Card title={t("title")} description={t("description")}>
      <TextField
        label={t("assumption")}
        value={draft.assumption}
        placeholder={t("assumptionPlaceholder")}
        onChange={(assumption) => setDraft({ ...draft, assumption })}
      />
      <fieldset>
        <legend className="text-sm font-semibold">{t("method")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TestMethodSchema.options.map((method) => (
            <label key={method} className={pillClass}>
              <input
                type="radio"
                className="sr-only"
                name="test-method"
                value={method}
                checked={draft.method === method}
                onChange={() => setDraft({ ...draft, method })}
              />
              {t(`methods.${method}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("measure")}
          value={draft.measure}
          placeholder={t("measurePlaceholder")}
          onChange={(measure) => setDraft({ ...draft, measure })}
        />
        <TextField
          label={t("threshold")}
          value={draft.threshold}
          placeholder={t("thresholdPlaceholder")}
          onChange={(threshold) => setDraft({ ...draft, threshold })}
        />
      </div>
      <SaveRow
        section="test-card"
        saving={saving}
        saved={saved}
        dirty={dirty}
        onSave={() => onSave(draft)}
      />
    </Card>
  );
}

const LEARNING_DECISIONS: readonly LearningDecision[] = [
  "continue",
  "change",
  "stop",
];

function LearningCardForm({
  card,
  saving,
  saved,
  onSave,
}: {
  card: LearningCard;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  onSave: (card: LearningCard) => void;
}) {
  const t = useTranslations("app.followThrough.learning");
  const [draft, setDraft] = useState(card);
  const dirty = JSON.stringify(draft) !== JSON.stringify(card);
  return (
    <Card title={t("title")} description={t("description")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          multiline
          max={FOLLOW_THROUGH_NOTE_MAX}
          label={t("observation")}
          value={draft.observation}
          onChange={(observation) => setDraft({ ...draft, observation })}
        />
        <TextField
          multiline
          max={FOLLOW_THROUGH_NOTE_MAX}
          label={t("insight")}
          value={draft.insight}
          onChange={(insight) => setDraft({ ...draft, insight })}
        />
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">{t("decision")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LEARNING_DECISIONS.map((decision) => (
            <label key={decision} className={pillClass}>
              <input
                type="radio"
                className="sr-only"
                name="learning-decision"
                value={decision}
                checked={draft.decision === decision}
                onChange={() => setDraft({ ...draft, decision })}
              />
              {t(`decisions.${decision}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <SaveRow
        section="learning"
        saving={saving}
        saved={saved}
        dirty={dirty}
        onSave={() => onSave(draft)}
      />
    </Card>
  );
}

function CheckInCard({
  checkIn,
  defaultDate,
  returnUrl,
  copy,
  saving,
  saved,
  onSave,
  onDownloadIcs,
  onCopyLink,
}: {
  checkIn: CheckIn;
  defaultDate: string;
  returnUrl: string;
  copy: FollowThroughCopyStatus;
  saving: FollowThroughSection | null;
  saved: FollowThroughSection | null;
  onSave: (checkIn: CheckIn) => void;
  onDownloadIcs: (checkIn: CheckIn) => void;
  onCopyLink: () => void;
}) {
  const t = useTranslations("app.followThrough.checkIn");
  const [draft, setDraft] = useState<CheckIn>({
    ...checkIn,
    date: checkIn.date ?? defaultDate,
  });
  const dirty = JSON.stringify(draft) !== JSON.stringify(checkIn);
  const dateId = useId();
  return (
    <Card title={t("title")} description={t("description")}>
      <div className="max-w-xs space-y-1">
        <label htmlFor={dateId} className="block text-sm font-semibold">
          {t("date")}
        </label>
        <input
          id={dateId}
          type="date"
          className={fieldClass}
          value={draft.date ?? ""}
          onChange={(event) =>
            setDraft({ ...draft, date: event.target.value || null })
          }
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!draft.date || saving !== null}
          onClick={() => onDownloadIcs(draft)}
        >
          <CalendarPlus aria-hidden="true" />
          {t("ics")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onCopyLink}
        >
          <Link2 aria-hidden="true" />
          {t("copyLink")}
        </Button>
      </div>
      {copy === "success" ? (
        <p role="status" className="text-sm">
          {t("copied")}
        </p>
      ) : null}
      {copy === "failed" ? (
        <div className="space-y-1">
          <p role="alert" className="text-sm">
            {t("copyFailed")}
          </p>
          <input
            readOnly
            aria-label={t("link")}
            className={fieldClass}
            value={returnUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
      <TextField
        label={t("spreadTo")}
        value={draft.spreadTo}
        placeholder={t("spreadToPlaceholder")}
        onChange={(spreadTo) => setDraft({ ...draft, spreadTo })}
      />
      <SaveRow
        section="check-in"
        saving={saving}
        saved={saved}
        dirty={dirty}
        onSave={() => onSave(draft)}
      />
    </Card>
  );
}

/**
 * 決めた後の「次の一歩」。成果画面の上のほうに置き、出して終わりにしないための欄。
 * 各カードは保存済みの値ごとに作り直し、ほかの人が別のカードを保存しても書きかけを消さない。
 */
export function OutcomeFollowThroughView({
  data,
  loading,
  error,
  notice,
  saving,
  saved,
  returned,
  returnUrl,
  defaultCheckInDate,
  checkInCopy,
  onRetry,
  onSave,
  onDownloadIcs,
  onCopyLink,
}: OutcomeFollowThroughViewProps) {
  const t = useTranslations("app.followThrough");
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading}
      className="mt-8 space-y-4"
      data-testid="outcome-follow-through"
    >
      <div>
        <h2 id={headingId} className="text-xl font-bold">
          {t("title")}
        </h2>
        <p className="mt-1 text-base leading-7">{t("lead")}</p>
      </div>
      {returned && data ? (
        <p
          role="status"
          className="rounded-lg bg-primary-soft px-4 py-3 text-base leading-7"
        >
          {t("returned")}
        </p>
      ) : null}
      {!data ? (
        loading ? (
          <p role="status" className={cardClass}>
            {t("loading")}
          </p>
        ) : (
          <div className={`${cardClass} space-y-3`}>
            <p role="alert">{error ?? t("loadError")}</p>
            <Button className="min-h-11" variant="outline" onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        )
      ) : (
        <>
          {notice ? (
            <p
              role="status"
              className="rounded-lg bg-warning-soft px-4 py-3 text-base text-warning"
            >
              {notice}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text"
            >
              {error}
            </p>
          ) : null}
          <StepsCard
            key={JSON.stringify(data.plan.steps)}
            steps={data.plan.steps}
            saving={saving}
            saved={saved}
            defaultDate={defaultCheckInDate}
            onSave={(value) => onSave({ section: "steps", value })}
          />
          <HypothesisCard
            key={JSON.stringify(data.plan.hypothesis)}
            hypothesis={data.plan.hypothesis}
            source={data.source}
            saving={saving}
            saved={saved}
            onSave={(value) => onSave({ section: "hypothesis", value })}
          />
          <TestCardForm
            key={JSON.stringify(data.plan.testCard)}
            card={data.plan.testCard}
            saving={saving}
            saved={saved}
            onSave={(value) => onSave({ section: "test-card", value })}
          />
          <LearningCardForm
            key={JSON.stringify(data.plan.learning)}
            card={data.plan.learning}
            saving={saving}
            saved={saved}
            onSave={(value) => onSave({ section: "learning", value })}
          />
          <CheckInCard
            key={JSON.stringify(data.plan.checkIn)}
            checkIn={data.plan.checkIn}
            defaultDate={defaultCheckInDate}
            returnUrl={returnUrl}
            copy={checkInCopy}
            saving={saving}
            saved={saved}
            onSave={(value) => onSave({ section: "check-in", value })}
            onDownloadIcs={onDownloadIcs}
            onCopyLink={onCopyLink}
          />
          <p className="text-sm text-muted-foreground">{t("sharedNote")}</p>
        </>
      )}
    </section>
  );
}
