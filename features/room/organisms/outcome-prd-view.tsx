"use client";

import { Bot, Check, Pencil, Workflow } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  PRD_SECTION_BODY_MAX,
  type PrdResponse,
  type PrdSection,
  type PrdSectionKey,
} from "@/contracts/outcome-prd";
import {
  cardClass,
  fieldClass,
  unavailableClass,
} from "../molecules/follow-through-card";

/** 直前に保存した節の結果。知らせはその節の保存ボタンの近くに出す。 */
export type PrdFeedback = {
  section: PrdSectionKey;
  kind: "saved" | "error";
} | null;

export type OutcomePrdViewProps = {
  data: PrdResponse | null;
  loading: boolean;
  loadError: string | null;
  saving: PrdSectionKey | null;
  feedback: PrdFeedback;
  onRetry: () => void;
  /** 1 つの節を保存する。版は container が付ける。 */
  onSave: (section: PrdSectionKey, body: string) => void;
  /** 自分の AI で書く案内など、見出しの下に置くもの。 */
  guide?: ReactNode;
  /** カードを組み立てるキャンバスへの入口。キャンバスの中の PRD では出さない。 */
  canvasHref?: string;
  /**
   * 書きかけを同じタブの sessionStorage に残すときの鍵の頭。
   * ログインなどで画面を離れて戻っても、保存していない書きかけを戻す。
   */
  draftKey?: string;
};

/**
 * 成果から書き起こす PRD の下書き。節ごとに書いて保存する。
 * ほかの人や AI が同じ節を先に書いたら、書きかけを残したまま知らせ、最新に戻せるようにする。
 */
export function OutcomePrdView({
  data,
  loading,
  loadError,
  saving,
  feedback,
  onRetry,
  onSave,
  guide,
  draftKey,
  canvasHref,
}: OutcomePrdViewProps) {
  const t = useTranslations("app.outcomePrd");
  const tGraph = useTranslations("app.outcomeGraph");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-8 space-y-4">
      <div>
        <h2 id={headingId} className="text-lg font-bold">
          {t("title")}
        </h2>
        <p className="mt-1 text-base leading-7">{t("lead")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("sharedNote")}</p>
        {canvasHref ? (
          <Button asChild variant="secondary" className="mt-3 min-h-11">
            <a href={canvasHref}>
              <Workflow aria-hidden="true" />
              {tGraph("open")}
            </a>
          </Button>
        ) : null}
      </div>
      {guide}
      {loadError ? (
        <div className="space-y-2 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text">
          <p role="alert">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onRetry}
          >
            {t("retry")}
          </Button>
        </div>
      ) : data ? (
        <div className={`${cardClass} space-y-6`}>
          {data.sections.map((section) => (
            <PrdSectionForm
              // 版が進んでも書きかけを残すため、節ごとに 1 つの form を保つ。
              key={section.key}
              section={section}
              saving={saving}
              feedback={feedback?.section === section.key ? feedback : null}
              onSave={(body) => onSave(section.key, body)}
              draftKey={draftKey ? `${draftKey}:${section.key}` : undefined}
            />
          ))}
        </div>
      ) : loading ? (
        <p role="status" className="text-base text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
    </section>
  );
}

/** 書きかけと、書き始めたときの本文と版。戻したときに、離れている間の保存を見分けるために版も残す。 */
type StoredDraft = { body: string; baseBody: string; baseRevision: number };

/** 同じタブに残した書きかけを読む。読めない環境（保存を止めた・プライベート）や形の違うものは無いものとする。 */
function readDraft(key: string | undefined): StoredDraft | null {
  if (!key) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "body" in value &&
      "baseBody" in value &&
      "baseRevision" in value &&
      typeof value.body === "string" &&
      typeof value.baseBody === "string" &&
      typeof value.baseRevision === "number"
    )
      return {
        body: value.body,
        baseBody: value.baseBody,
        baseRevision: value.baseRevision,
      };
    return null;
  } catch {
    return null;
  }
}
function writeDraft(key: string | undefined, value: StoredDraft | null) {
  if (!key) return;
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 残せなくても書くことはできる。
  }
}

function PrdSectionForm({
  section,
  saving,
  feedback,
  onSave,
  draftKey,
}: {
  section: PrdSection;
  draftKey?: string;
  saving: PrdSectionKey | null;
  feedback: PrdFeedback;
  onSave: (body: string) => void;
}) {
  const t = useTranslations("app.outcomePrd");
  const id = useId();
  const [stored] = useState(() => readDraft(draftKey));
  const [draft, setDraft] = useState(() => stored?.body ?? section.body);
  // 書き始めたときの本文と版。版が進んだとき、書きかけかどうかをこれで見分ける。
  // 戻した書きかけは、書き始めたときの版を引き継ぎ、離れている間の保存を知らせる。
  const [base, setBase] = useState(() =>
    stored
      ? { body: stored.baseBody, revision: stored.baseRevision }
      : { body: section.body, revision: section.revision },
  );
  // 保存していない書きかけだけを残し、保存した・最新に戻したら消す。
  useEffect(() => {
    writeDraft(
      draftKey,
      draft !== section.body
        ? { body: draft, baseBody: base.body, baseRevision: base.revision }
        : null,
    );
  }, [draftKey, draft, section.body, base]);
  if (
    section.revision !== base.revision &&
    (draft === base.body || draft === section.body)
  ) {
    // 書きかけが無い・保存した本文と同じなら、最新へそろえる。
    setDraft(section.body);
    setBase({ body: section.body, revision: section.revision });
  }
  const stale = section.revision !== base.revision;
  const dirty = draft !== section.body;
  const saved = feedback?.kind === "saved" && !dirty && !stale;
  const label = t(`sections.${section.key}.label`);
  // 空の節は畳み、書くと決めた節だけ入力欄を開く。区画が縦に長くなりすぎないようにする。
  const [opened, setOpened] = useState(false);
  const expanded = opened || section.body !== "" || draft !== "";
  const field = useRef<HTMLTextAreaElement>(null);
  const focusField = useRef(false);
  useEffect(() => {
    if (!focusField.current) return;
    focusField.current = false;
    field.current?.focus();
  });
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (dirty && saving === null) onSave(draft);
      }}
    >
      <fieldset aria-labelledby={`${id}-label`} className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <label
            id={`${id}-label`}
            htmlFor={id}
            className="text-base font-bold"
          >
            {label}
          </label>
          {section.author === "ai" && !dirty ? (
            <span
              id={`${id}-ai`}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground"
            >
              <Bot aria-hidden="true" className="size-4" />
              {t("byAi")}
            </span>
          ) : null}
        </div>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {t(`sections.${section.key}.hint`)}
        </p>
        {expanded ? (
          <textarea
            ref={field}
            id={id}
            aria-describedby={
              section.author === "ai" && !dirty
                ? `${id}-hint ${id}-ai`
                : `${id}-hint`
            }
            className={`${fieldClass} min-h-24`}
            rows={3}
            maxLength={PRD_SECTION_BODY_MAX}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-label={t("writeSection", { label })}
            onClick={() => {
              focusField.current = true;
              setOpened(true);
            }}
          >
            <Pencil aria-hidden="true" />
            {t("write")}
          </Button>
        )}
        {/* 読み上げの領域は常に置き、中身だけを入れ替える。 */}
        <p role="status" className="sr-only">
          {stale ? t("conflict") : saved ? t("saved") : ""}
        </p>
        {stale ? (
          <div className="space-y-2 rounded-lg bg-warning-soft px-4 py-3 text-base text-warning">
            <p aria-hidden="true">{t("conflict")}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                // 押したボタンは消えるので、本文の欄へフォーカスを戻す。
                focusField.current = true;
                setDraft(section.body);
                setBase({ body: section.body, revision: section.revision });
              }}
            >
              {t("useLatest")}
            </Button>
          </div>
        ) : null}
        {feedback?.kind === "error" ? (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text"
          >
            {t("saveError")}
          </p>
        ) : null}
        {expanded ? (
          <div className="flex flex-wrap items-center gap-3">
            {/* 短い通信待ちでは文言を変えず、二重の保存だけを防ぐ（DESIGN.md）。 */}
            <Button
              type="submit"
              className={`min-h-11 ${unavailableClass}`}
              aria-disabled={saving !== null || !dirty}
            >
              {t("save")}
            </Button>
            {saved ? (
              <p
                aria-hidden="true"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground"
              >
                <Check className="size-4" />
                {t("saved")}
              </p>
            ) : null}
          </div>
        ) : null}
      </fieldset>
    </form>
  );
}
