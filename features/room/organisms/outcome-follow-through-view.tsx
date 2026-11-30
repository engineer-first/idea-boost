"use client";

import { CalendarPlus, Check, Link2, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  type Ref,
  useId,
  useRef,
  useState,
} from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
  LearningDecisionSchema,
  type NextStep,
  NextStepStatusSchema,
  type TestCard,
  TestMethodSchema,
} from "@/contracts/outcome-follow-through";
import {
  draftHypothesis,
  formatHypothesis,
  type NextStepChange,
} from "../logic/follow-through";

/** 版は container が付ける。view は区画と値だけを返す。 */
export type FollowThroughEdit = FollowThroughUpdate extends infer Update
  ? Update extends FollowThroughUpdate
    ? Omit<Update, "revision">
    : never
  : never;
export type FollowThroughCopyStatus = "idle" | "success" | "failed";
/**
 * 直前に保存したカードの結果。知らせはそのカードの保存ボタンの近くに出す。
 * outdated は、一歩の操作をほかの人の変更に当て直せなかったとき（消された一歩など）。
 */
export type FollowThroughFeedback = {
  section: FollowThroughSection;
  kind: "saved" | "error" | "outdated";
} | null;

export type OutcomeFollowThroughViewProps = {
  data: FollowThroughResponse | null;
  loading: boolean;
  loadError: string | null;
  feedback: FollowThroughFeedback;
  saving: FollowThroughSection | null;
  /** カレンダーのリンクから戻ってきたとき。 */
  returned: boolean;
  returnUrl: string;
  defaultCheckInDate: string;
  checkInCopy: FollowThroughCopyStatus;
  onRetry: () => void;
  /** 保存できたら true。 */
  onSave: (edit: FollowThroughEdit) => Promise<boolean>;
  onStepChange: (change: NextStepChange) => Promise<boolean>;
  onDownloadIcs: (checkIn: CheckIn) => void;
  onCopyLink: () => void;
};

const fieldClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const cardClass = "rounded-lg border border-border bg-card p-4 sm:p-6";
// 選んだ状態は主色を使わず、線と面と太字で示す（DESIGN.md の色・状態）。
const pillClass =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 text-base has-checked:border-foreground has-checked:bg-muted has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring";
const toggleClass =
  "inline-flex min-h-11 items-center rounded-full border border-border px-4 text-base aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:font-semibold aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
// 押せない間も disabled にしない。押した直後に disabled にするとブラウザがフォーカスを外すため、
// aria-disabled で伝え、操作は送信側で止める。見た目は Button の disabled と同じにする。
const unavailableClass =
  "aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:border-line-strong aria-disabled:bg-background aria-disabled:text-muted-foreground aria-disabled:shadow-none aria-disabled:hover:bg-background aria-disabled:active:translate-y-0";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const identity = <T,>(value: T) => value;

/**
 * カードの書きかけ。保存済みの値が変わっても、手元で書き換えていなければ取り込み、
 * 書きかけがあれば残して stale にする（ほかの人の保存で入力を消さない）。
 */
function useDraft<T>(saved: T, initial: (value: T) => T = identity) {
  const [state, setState] = useState(() => ({
    base: saved,
    draft: initial(saved),
    stale: false,
  }));
  if (!same(state.base, saved)) {
    const untouched =
      same(state.draft, initial(state.base)) ||
      same(state.draft, initial(saved));
    setState(
      untouched
        ? { base: saved, draft: initial(saved), stale: false }
        : { base: saved, draft: state.draft, stale: true },
    );
  }
  return {
    draft: state.draft,
    dirty: !same(state.draft, initial(saved)),
    // 書きかけを最新と同じ内容に戻したら、重なりの知らせは要らない。
    stale: state.stale && !same(state.draft, initial(saved)),
    setDraft: (draft: T) => setState((current) => ({ ...current, draft })),
    reset: () => setState({ base: saved, draft: initial(saved), stale: false }),
  };
}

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

/**
 * カードの知らせ。「保存しました」は常にある読み上げ領域（見た目は隠す）に入れ、
 * 見た目の表示は別に出す。失敗と重なりはその場に出す。
 */
function CardFeedback({
  section,
  feedback,
  stale,
  dirty = false,
  onReset,
}: {
  section: FollowThroughSection;
  feedback: FollowThroughFeedback;
  stale: boolean;
  /** 保存した後にまた書き換えたら、「保存しました」を消す。 */
  dirty?: boolean;
  onReset?: () => void;
}) {
  const t = useTranslations("app.followThrough");
  const mine = feedback?.section === section ? feedback.kind : null;
  const saved = mine === "saved" && !stale && !dirty;
  return (
    <>
      <p role="status" className="sr-only">
        {saved ? t("saved") : ""}
      </p>
      {saved ? (
        <p
          aria-hidden="true"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground"
        >
          <Check className="size-4" />
          {t("saved")}
        </p>
      ) : null}
      {mine === "error" || mine === "outdated" ? (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text"
        >
          {mine === "error" ? t("saveError") : t("steps.outdated")}
        </p>
      ) : null}
      {stale ? (
        <div className="space-y-2 rounded-lg bg-warning-soft px-4 py-3 text-base text-warning">
          <p role="status">{t("conflict")}</p>
          {onReset ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onReset}
            >
              {t("useLatest")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Card({
  title,
  description,
  headingRef,
  children,
}: {
  title: string;
  description?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cardClass}>
      <h3
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="text-base font-bold focus-visible:outline-none"
      >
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

/** カードの入力と保存ボタン。Enter でも保存できるよう form にする。 */
function CardForm({
  dirty,
  saving,
  onSubmit,
  children,
}: {
  dirty: boolean;
  saving: FollowThroughSection | null;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("app.followThrough");
  return (
    <form
      className="space-y-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (dirty && saving === null) onSubmit();
      }}
    >
      {children}
      {/* 短い通信待ちでは文言を変えず、二重の保存だけを防ぐ（DESIGN.md）。 */}
      <Button
        type="submit"
        className={`min-h-11 ${unavailableClass}`}
        aria-disabled={saving !== null || !dirty}
      >
        {t("save")}
      </Button>
    </form>
  );
}

/** 共有の一歩は戻せないので、消す前に確かめる（DESIGN.md の危険な操作）。 */
function RemoveStepButton({
  action,
  busy,
  onConfirm,
}: {
  action: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations("app.followThrough.steps");
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => setOpen(next && !busy)}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-label={t("remove", { action })}
          aria-disabled={busy || undefined}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">
            {t("removeTitle", { action })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("removeDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">
            {t("removeCancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="min-h-11"
            onClick={onConfirm}
          >
            {t("removeConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function StepsCard({
  steps,
  saving,
  feedback,
  defaultDate,
  onChange,
}: {
  steps: NextStep[];
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  defaultDate: string;
  onChange: (change: NextStepChange) => Promise<boolean>;
}) {
  const t = useTranslations("app.followThrough.steps");
  const locale = useLocale();
  const [owner, setOwner] = useState("");
  const [action, setAction] = useState("");
  const [due, setDue] = useState(defaultDate);
  const dueId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const full = steps.length >= FOLLOW_THROUGH_STEPS_MAX;
  const busy = saving !== null;
  const canAdd = owner.trim() !== "" && action.trim() !== "" && !full && !busy;
  return (
    <Card title={t("title")} headingRef={heading}>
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
                  className={`min-w-0 text-base leading-7 [overflow-wrap:anywhere] ${step.status === "dropped" ? "text-muted-foreground line-through" : ""}`}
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
                <RemoveStepButton
                  action={step.action}
                  busy={busy}
                  onConfirm={async () => {
                    // 消した一歩のボタンは無くなるので、カードの見出しへフォーカスを戻す。
                    if (await onChange({ kind: "remove", id: step.id }))
                      heading.current?.focus();
                  }}
                />
              </div>
              {/* その場で保存するので、矢印キーで選択が動くラジオではなく押しボタンにする。 */}
              <fieldset className="flex min-w-0 flex-wrap gap-2">
                <legend className="sr-only">
                  {t("statusLabel", { action: step.action })}
                </legend>
                {NextStepStatusSchema.options.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={toggleClass}
                    aria-pressed={step.status === status}
                    aria-disabled={busy || undefined}
                    onClick={() => {
                      if (!busy && step.status !== status)
                        void onChange({ kind: "status", id: step.id, status });
                    }}
                  >
                    {t(`status.${status}`)}
                  </button>
                ))}
              </fieldset>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,11rem)_minmax(0,1fr)]"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canAdd) return;
          const saved = await onChange({
            kind: "add",
            step: {
              id: crypto.randomUUID(),
              owner: owner.trim(),
              action: action.trim(),
              due: due || null,
              status: "planned",
            },
          });
          if (saved) {
            setOwner("");
            setAction("");
          }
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
            className={`min-h-11 ${unavailableClass}`}
            aria-disabled={!canAdd}
          >
            <Plus aria-hidden="true" />
            {t("add")}
          </Button>
          {full ? (
            <span className="text-sm text-muted-foreground">
              {t("full", { max: FOLLOW_THROUGH_STEPS_MAX })}
            </span>
          ) : null}
        </div>
      </form>
      <CardFeedback section="steps" feedback={feedback} stale={false} />
    </Card>
  );
}

const HYPOTHESIS_FIELDS = [
  "who",
  "problem",
  "method",
  "alternative",
  "difference",
] as const;

function HypothesisCard({
  hypothesis,
  source,
  saving,
  feedback,
  onSave,
}: {
  hypothesis: Hypothesis;
  source: FollowThroughSource;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onSave: (hypothesis: Hypothesis) => void;
}) {
  const t = useTranslations("app.followThrough.hypothesis");
  const locale = useLocale() === "en" ? "en" : "ja";
  const { draft, dirty, stale, setDraft, reset } = useDraft(hypothesis);
  const suggestion = draftHypothesis(source);
  const canDraft = HYPOTHESIS_FIELDS.some(
    (key) => !draft[key].trim() && suggestion[key],
  );
  return (
    <Card title={t("title")} description={t("description")}>
      <div>
        <Button
          type="button"
          variant="outline"
          className={`min-h-11 ${unavailableClass}`}
          aria-disabled={!canDraft}
          onClick={() =>
            canDraft &&
            setDraft(
              Object.fromEntries(
                HYPOTHESIS_FIELDS.map((key) => [
                  key,
                  draft[key].trim() ? draft[key] : suggestion[key],
                ]),
              ) as Hypothesis,
            )
          }
        >
          {t("draft")}
        </Button>
        <p className="mt-1 text-sm text-muted-foreground">{t("draftNote")}</p>
      </div>
      <CardForm dirty={dirty} saving={saving} onSubmit={() => onSave(draft)}>
        <div className="grid gap-3 sm:grid-cols-2">
          {HYPOTHESIS_FIELDS.map((key) => (
            <TextField
              key={key}
              label={t(key)}
              value={draft[key]}
              onChange={(value) => setDraft({ ...draft, [key]: value })}
            />
          ))}
        </div>
        <figure className="rounded-lg bg-muted px-4 py-3">
          <figcaption className="text-sm font-semibold text-muted-foreground">
            {t("preview")}
          </figcaption>
          <p className="mt-1 text-base leading-7 [overflow-wrap:anywhere]">
            {formatHypothesis(draft, locale)}
          </p>
        </figure>
      </CardForm>
      <CardFeedback
        section="hypothesis"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
      />
    </Card>
  );
}

function TestCardForm({
  card,
  saving,
  feedback,
  onSave,
}: {
  card: TestCard;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onSave: (card: TestCard) => void;
}) {
  const t = useTranslations("app.followThrough.testCard");
  const { draft, dirty, stale, setDraft, reset } = useDraft(card);
  const name = useId();
  return (
    <Card title={t("title")} description={t("description")}>
      <CardForm dirty={dirty} saving={saving} onSubmit={() => onSave(draft)}>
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
                  name={name}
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
      </CardForm>
      <CardFeedback
        section="test-card"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
      />
    </Card>
  );
}

function LearningCardForm({
  card,
  saving,
  feedback,
  onSave,
}: {
  card: LearningCard;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onSave: (card: LearningCard) => void;
}) {
  const t = useTranslations("app.followThrough.learning");
  const { draft, dirty, stale, setDraft, reset } = useDraft(card);
  const name = useId();
  return (
    <Card title={t("title")} description={t("description")}>
      <CardForm dirty={dirty} saving={saving} onSubmit={() => onSave(draft)}>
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
            {LearningDecisionSchema.options.map((decision) => (
              <label key={decision} className={pillClass}>
                <input
                  type="radio"
                  className="sr-only"
                  name={name}
                  value={decision}
                  checked={draft.decision === decision}
                  onChange={() => setDraft({ ...draft, decision })}
                />
                {t(`decisions.${decision}`)}
              </label>
            ))}
          </div>
        </fieldset>
      </CardForm>
      <CardFeedback
        section="learning"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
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
  feedback,
  onSave,
  onDownloadIcs,
  onCopyLink,
}: {
  checkIn: CheckIn;
  defaultDate: string;
  returnUrl: string;
  copy: FollowThroughCopyStatus;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onSave: (checkIn: CheckIn) => void;
  onDownloadIcs: (checkIn: CheckIn) => void;
  onCopyLink: () => void;
}) {
  const t = useTranslations("app.followThrough.checkIn");
  // 日付が未保存なら既定の日を入れておく。触っていなければ書きかけとは見なさない。
  const { draft, dirty, stale, setDraft, reset } = useDraft(
    checkIn,
    (value) => ({ ...value, date: value.date ?? defaultDate }),
  );
  const dateId = useId();
  return (
    <Card title={t("title")} description={t("description")}>
      <CardForm dirty={dirty} saving={saving} onSubmit={() => onSave(draft)}>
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
            className={`min-h-11 ${unavailableClass}`}
            aria-disabled={!draft.date || saving !== null}
            onClick={() => {
              if (draft.date && saving === null) onDownloadIcs(draft);
            }}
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
      </CardForm>
      <CardFeedback
        section="check-in"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
      />
    </Card>
  );
}

/**
 * 決めた後の「次の一歩」。成果画面の決定内容のすぐ下に置き、出して終わりにしないための欄。
 * カードは作り直さず、書きかけ・フォーカスを保ったまま最新の保存内容を取り込む。
 */
export function OutcomeFollowThroughView({
  data,
  loading,
  loadError,
  feedback,
  saving,
  returned,
  returnUrl,
  defaultCheckInDate,
  checkInCopy,
  onRetry,
  onSave,
  onStepChange,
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
            <p role="alert">{loadError ?? t("loadError")}</p>
            <Button className="min-h-11" variant="outline" onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        )
      ) : (
        <>
          <StepsCard
            steps={data.plan.steps}
            saving={saving}
            feedback={feedback}
            defaultDate={defaultCheckInDate}
            onChange={onStepChange}
          />
          <HypothesisCard
            hypothesis={data.plan.hypothesis}
            source={data.source}
            saving={saving}
            feedback={feedback}
            onSave={(value) => void onSave({ section: "hypothesis", value })}
          />
          <TestCardForm
            card={data.plan.testCard}
            saving={saving}
            feedback={feedback}
            onSave={(value) => void onSave({ section: "test-card", value })}
          />
          <LearningCardForm
            card={data.plan.learning}
            saving={saving}
            feedback={feedback}
            onSave={(value) => void onSave({ section: "learning", value })}
          />
          <CheckInCard
            checkIn={data.plan.checkIn}
            defaultDate={defaultCheckInDate}
            returnUrl={returnUrl}
            copy={checkInCopy}
            saving={saving}
            feedback={feedback}
            onSave={(value) => void onSave({ section: "check-in", value })}
            onDownloadIcs={onDownloadIcs}
            onCopyLink={onCopyLink}
          />
          <p className="text-sm text-muted-foreground">{t("sharedNote")}</p>
        </>
      )}
    </section>
  );
}
