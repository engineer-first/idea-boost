"use client";

import { EditorView } from "@codemirror/view";
import { Bot, ListPlus, LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type MouseEvent,
  useCallback,
  useId,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type {
  PrdResponse,
  PrdSection,
  PrdSectionKey,
} from "@/contracts/outcome-prd";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import { cn } from "@/lib/utils";
import { prdCaretFrom, prdCaretSelection } from "../logic/prd-caret";
import {
  PrdSectionEditor,
  type PrdSlashSource,
} from "../molecules/prd-section-editor";
import type { OutcomePrdViewProps, PrdAiAsk } from "./outcome-prd-view";
import styles from "./outcome-prd-view.module.css";

/** 盤面の材料を入れる節。 */
const MATERIALS_SECTION: PrdSectionKey = "screens";

export type OutcomePrdSectionsProps = Pick<
  OutcomePrdViewProps,
  "materials" | "continueUrl" | "aiAsk" | "caret" | "onCaretChange"
> & {
  data: PrdResponse;
  doc: Y.Doc;
  awareness: Awareness | null;
  readOnly: boolean;
};

/** 企画書の節と入力欄。編集の部品が要るので、OutcomePrdView が使うときに読む（outcome-prd-sections-lazy）。 */
export function OutcomePrdSections({
  data,
  doc,
  awareness,
  readOnly,
  materials,
  continueUrl,
  aiAsk,
  caret,
  onCaretChange,
}: OutcomePrdSectionsProps) {
  // 「/」から入れる、このルームで決めた内容。
  const source = data.source;
  const slash = useMemo(
    (): PrdSlashSource => ({
      issue: source.issue,
      question: source.question,
      idea: source.idea,
    }),
    [source],
  );
  // 開いた直後に、別の開き方で打っていた位置へ戻す。描き直しのたびには戻さない。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いた後の caret の変化では戻さない
  const restore = useMemo(
    () =>
      caret
        ? { section: caret.section, selection: prdCaretSelection(caret, doc) }
        : null,
    [doc],
  );
  return (
    <div className={styles.sections}>
      {data.sections.map((section) => {
        const text = doc.getText(prdDocTextKey(section.key));
        const restored = restore?.section === section.key ? restore : null;
        return (
          <PrdSectionField
            key={section.key}
            section={section}
            text={text}
            awareness={awareness}
            readOnly={readOnly}
            slash={slash}
            materials={
              section.key === MATERIALS_SECTION ? materials : undefined
            }
            continueUrl={continueUrl}
            aiAsk={aiAsk}
            focus={restored !== null}
            initialSelection={restored?.selection ?? undefined}
            onSelectionChange={
              onCaretChange
                ? (selection) =>
                    onCaretChange(prdCaretFrom(section.key, text, selection))
                : undefined
            }
          />
        );
      })}
    </div>
  );
}

/** 入力欄へカーソルを移す。打っていた位置（入力欄が持つ選択）へ戻る。 */
export function focusPrdEditor(content: HTMLElement): void {
  EditorView.findFromDOM(content)?.focus();
}

/** 節の名前や余白を押しても書けるよう、その節の入力欄の終わりへカーソルを置く。 */
function writeFromSection(event: MouseEvent<HTMLElement>) {
  if (
    event.target instanceof Element &&
    event.target.closest("button, a, [role=listbox], .cm-editor")
  )
    return;
  const editor = event.currentTarget.querySelector<HTMLElement>(".cm-editor");
  const view = editor ? EditorView.findFromDOM(editor) : null;
  if (!view || view.state.readOnly) return;
  // 本文を引いて選び、節の余白で離したときは、選んだ所を残す。
  if (view.hasFocus && !view.state.selection.main.empty) return;
  view.focus();
  view.dispatch({ selection: { anchor: view.state.doc.length } });
}

/** 節の今の本文。ほかの人が打つたびに変わる。 */
function useText(text: Y.Text): string {
  const subscribe = useCallback(
    (onChange: () => void) => {
      text.observe(onChange);
      return () => text.unobserve(onChange);
    },
    [text],
  );
  return useSyncExternalStore(
    subscribe,
    () => text.toString(),
    () => text.toString(),
  );
}

function PrdSectionField({
  section,
  text,
  awareness,
  readOnly,
  slash,
  materials,
  continueUrl,
  aiAsk,
  focus,
  initialSelection,
  onSelectionChange,
}: {
  /** REST で読んだ節。AI が書いた節かを見分けるのに使う。 */
  section: PrdSection;
  text: Y.Text;
  awareness: Awareness | null;
  readOnly: boolean;
  slash: PrdSlashSource;
  materials?: OutcomePrdViewProps["materials"];
  continueUrl?: OutcomePrdViewProps["continueUrl"];
  aiAsk?: PrdAiAsk;
  focus: boolean;
  initialSelection?: { anchor: number; head: number };
  onSelectionChange?: (selection: { anchor: number; head: number }) => void;
}) {
  const t = useTranslations("app.outcomePrd");
  const tCard = useTranslations("app.prdCard");
  const tAssist = useTranslations("app.aiAssist");
  const id = useId();
  // この節の、自分の AI の答えを待っている依頼。
  const pending = aiAsk?.pending(section.key) ?? null;
  const body = useText(text);
  // AI が書いた本文のままの間だけ、AI が書いたことを添える。人が書き足したら外す。
  const byAi = section.author === "ai" && body === section.body;
  const label = t(`sections.${section.key}.label`);
  const written = body.trim() !== "";
  // 節の続きを頼む入口。待ち受ける自分の AI があればその場で、無ければ自分の Claude を開く。
  const continueHref =
    continueUrl && !aiAsk?.listening && !pending && written && !readOnly
      ? continueUrl(section.key, label)
      : null;
  const continueInPlace =
    aiAsk?.listening === true && !pending && written && !readOnly;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: キーボードでは入力欄へ直に移れる
    <fieldset
      aria-labelledby={`${id}-label`}
      className={cn("min-w-0", styles.section)}
      onClick={writeFromSection}
    >
      <div className={styles.head}>
        <h3 id={`${id}-label`} className={styles.label}>
          {label}
        </h3>
        {byAi ? (
          <span
            id={`${id}-ai`}
            className={cn(
              "inline-flex items-center gap-1 text-sm text-muted-foreground",
              styles.byAi,
            )}
          >
            <Bot aria-hidden="true" className="size-4" />
            {t("byAi")}
          </span>
        ) : null}
        {/* 節の操作は文言を足さず、見出しの右の印で置く。名前は読み上げと指したときに出す。 */}
        <div className={styles.tools}>
          {materials && !readOnly ? (
            <Hint
              label={
                materials.available
                  ? tCard("insertMaterials")
                  : tCard("noMaterials")
              }
            >
              {/* 押せない間も理由を出せるよう、ヒントは外側の枠で受ける。 */}
              <span className="inline-flex">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="min-h-11 min-w-11"
                  aria-label={tCard("insertMaterials")}
                  disabled={!materials.available}
                  onClick={() => {
                    const added = materials.build();
                    if (!added) return;
                    // 押した時点の写しを節の末尾に足す。人が書いた文は消さない。
                    const prefix = text.length > 0 ? "\n\n" : "";
                    text.insert(text.length, `${prefix}${added}`);
                  }}
                >
                  <ListPlus aria-hidden="true" />
                </Button>
              </span>
            </Hint>
          ) : null}
          {continueInPlace ? (
            <Hint label={tCard("continueAi")}>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="min-h-11 min-w-11"
                aria-label={tCard("continueAi")}
                onClick={() => aiAsk?.ask(section.key)}
              >
                <Sparkles aria-hidden="true" className="text-ai" />
              </Button>
            </Hint>
          ) : continueHref ? (
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
            >
              <a
                href={continueHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={tCard("continueAi")}
                title={tCard("continueAi")}
              >
                <Sparkles aria-hidden="true" className="text-ai" />
              </a>
            </Button>
          ) : null}
        </div>
      </div>
      <div className={styles.body}>
        <PrdSectionEditor
          text={text}
          awareness={awareness}
          labelledBy={`${id}-label`}
          // 入力欄を作り直さないよう固定する。AI の印が無いときの id は読み上げで無視される。
          describedBy={`${id}-ai`}
          autoFocus={focus}
          initialSelection={initialSelection}
          onSelectionChange={onSelectionChange}
          readOnly={readOnly}
          slash={slash}
        />
      </div>
      {pending ? (
        <div className={styles.waiting}>
          <LoaderCircle
            aria-hidden="true"
            className="size-4 text-ai motion-safe:animate-spin"
          />
          <span role="status">{tAssist("waiting")}</span>
          {/* AI が受け取った後は、書いた版を取り消せないので、やめられない。 */}
          {pending.status === "waiting" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => aiAsk?.cancel(pending.id)}
            >
              {tAssist("cancel")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}
