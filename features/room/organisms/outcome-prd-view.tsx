"use client";

import {
  Bot,
  CloudOff,
  ExternalLink,
  ListPlus,
  LoaderCircle,
  Pencil,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { Button } from "@/components/ui/button";
import type { AiRequestStatus } from "@/contracts/ai-requests";
import type {
  PrdResponse,
  PrdSection,
  PrdSectionKey,
} from "@/contracts/outcome-prd";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import { MemberColorChip } from "@/features/room-members";
import type { PrdDocStatus, PrdPeer } from "../logic/use-prd-doc";
import { cardClass } from "../molecules/follow-through-card";
import {
  PrdSectionEditor,
  type PrdSlashSource,
} from "../molecules/prd-section-editor";

export type OutcomePrdViewProps = {
  /** 決めた内容・節の書き手・自分の AI の案内（REST）。 */
  data: PrdResponse | null;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  /** 同時に書く文書。そろうまでは null。 */
  doc: Y.Doc | null;
  awareness: Awareness | null;
  status: PrdDocStatus;
  /** いま一緒に開いているほかの人。 */
  peers: PrdPeer[];
  /** サーバーが閉じた後に、画面を読み込み直す。 */
  onReload: () => void;
  /** 自分の AI で書く案内など、見出しの下に置くもの。 */
  guide?: ReactNode;
  /**
   * 「画面と流れ」の節に、盤面の画面と投資の合計を入れるボタンを出す（続きのキャンバス、ADR 0052）。
   * build は押した時点の文字を返す。材料が無ければ null。
   */
  materials?: { available: boolean; build: () => string | null };
  /** 書きかけの節から、続きを自分の AI に頼むリンクの行き先。出さないなら null。 */
  continueUrl?: (section: PrdSectionKey, label: string) => string | null;
  /**
   * 自分の AI が待ち受けていれば、外へ移らずにその場で節の続きを頼む（ADR 0057）。
   * pending はその節の答えの無い依頼。待ち受けていなければ continueUrl のリンクに戻る。
   */
  aiAsk?: PrdAiAsk;
};

export type PrdAiAsk = {
  listening: boolean;
  pending: (
    section: PrdSectionKey,
  ) => { id: string; status: AiRequestStatus } | null;
  ask: (section: PrdSectionKey) => void;
  cancel: (id: string) => void;
  /** 自分の AI が節に答えた数。増えたら、だれが書いたか（AI の印）を読み直す。 */
  answered?: number;
};

/** 盤面の材料を入れる節。 */
const MATERIALS_SECTION: PrdSectionKey = "screens";

/**
 * 成果から書き起こす PRD の下書き。この成果を見られる人どうしで、同じ文を同時に書く。
 * 打った文字はすぐ届くので保存のボタンは無い。相手のカーソルと名前は入力欄の中に出る。
 */
export function OutcomePrdView({
  data,
  loading,
  loadError,
  onRetry,
  doc,
  awareness,
  status,
  peers,
  onReload,
  guide,
  materials,
  continueUrl,
  aiAsk,
}: OutcomePrdViewProps) {
  const t = useTranslations("app.outcomePrd");
  const headingId = useId();
  const peersId = useId();
  const guideRef = useRef<HTMLDivElement>(null);
  const hasGuide = guide !== undefined && guide !== null;
  // 「/」から入れる、このルームで決めた内容と、自分の AI をつなぐ案内への入口。
  const source = data?.source;
  const slash = useMemo((): PrdSlashSource => {
    const askAi = () => {
      const target = guideRef.current;
      if (!target) return;
      target.scrollIntoView?.({ behavior: "smooth", block: "start" });
      target.focus({ preventScroll: true });
    };
    return {
      issue: source?.issue,
      question: source?.question,
      idea: source?.idea,
      onAskAi: hasGuide ? askAi : undefined,
    };
  }, [source, hasGuide]);
  // 一度もそろっていない間（connecting・unreachable）は入力欄を出さない。
  // サーバーが閉じた後は、届いていた本文を読めるまま残す。
  const ready =
    data !== null &&
    doc !== null &&
    status !== "connecting" &&
    status !== "unreachable";
  return (
    <section aria-labelledby={headingId} className="mt-8 space-y-4">
      <div>
        <h2 id={headingId} className="text-lg font-bold">
          {t("title")}
        </h2>
        <p className="mt-1 text-base leading-7">{t("lead")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("sharedNote")}</p>
      </div>
      {hasGuide ? (
        <div ref={guideRef} tabIndex={-1} className="outline-none">
          {guide}
        </div>
      ) : null}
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
      ) : null}
      {status === "closed" || status === "unreachable" ? (
        <div className="space-y-2 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text">
          <p role="alert">
            {status === "closed" ? t("closed") : t("unreachable")}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onReload}
          >
            {t("reload")}
          </Button>
        </div>
      ) : null}
      {/* 読み上げの領域は常に置き、中身だけを入れ替える。 */}
      <p role="status" className="sr-only">
        {status === "offline" ? t("offline") : ""}
      </p>
      {status === "offline" ? (
        <p
          aria-hidden="true"
          className="flex items-start gap-2 rounded-lg bg-warning-soft px-4 py-3 text-base text-warning"
        >
          <CloudOff className="mt-1 size-4 shrink-0" />
          {t("offline")}
        </p>
      ) : null}
      {ready ? (
        <div className={`${cardClass} space-y-6`}>
          {peers.length > 0 ? (
            <div className="space-y-2">
              <p id={peersId} className="text-sm text-muted-foreground">
                {t("peers")}
              </p>
              <ul aria-labelledby={peersId} className="flex flex-wrap gap-2">
                {peers.map((peer) => (
                  <li
                    key={peer.clientId}
                    className="inline-flex min-h-8 items-center gap-2 rounded-full border border-border px-3 text-sm"
                  >
                    {peer.colorId ? (
                      <MemberColorChip color={peer.colorId} />
                    ) : null}
                    {peer.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {data.sections.map((section) => (
            <PrdSectionField
              key={section.key}
              section={section}
              text={doc.getText(prdDocTextKey(section.key))}
              awareness={awareness}
              readOnly={status === "closed"}
              slash={slash}
              materials={
                section.key === MATERIALS_SECTION ? materials : undefined
              }
              continueUrl={continueUrl}
              aiAsk={aiAsk}
            />
          ))}
        </div>
      ) : (loading || status === "connecting") && !loadError ? (
        <p role="status" className="text-base text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
    </section>
  );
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
  // 空の節は畳み、書くと決めた節だけ入力欄を開く。区画が縦に長くなりすぎないようにする。
  // 一度開いた欄は、本文を全部消しても閉じない（打ち直している人の欄が消えないように）。
  const [opened, setOpened] = useState(body !== "");
  if (body !== "" && !opened) setOpened(true);
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  const expanded = opened;
  return (
    <fieldset aria-labelledby={`${id}-label`} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span id={`${id}-label`} className="text-base font-bold">
          {label}
        </span>
        {byAi ? (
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
      {materials && !readOnly ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!materials.available}
            onClick={() => {
              const added = materials.build();
              if (!added) return;
              // 押した時点の写しを節の末尾に足す。人が書いた文は消さない。
              const prefix = text.length > 0 ? "\n\n" : "";
              text.insert(text.length, `${prefix}${added}`);
              setOpened(true);
            }}
          >
            <ListPlus aria-hidden="true" />
            {tCard("insertMaterials")}
          </Button>
          {materials.available ? null : (
            <span className="text-sm text-muted-foreground">
              {tCard("noMaterials")}
            </span>
          )}
        </div>
      ) : null}
      {expanded ? (
        <PrdSectionEditor
          text={text}
          awareness={awareness}
          labelledBy={`${id}-label`}
          // 入力欄を作り直さないよう固定する。AI の印が無いときの id は読み上げで無視される。
          describedBy={`${id}-hint ${id}-ai`}
          autoFocus={focusOnOpen}
          readOnly={readOnly}
          slash={slash}
        />
      ) : readOnly ? null : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-label={t("writeSection", { label })}
          onClick={() => {
            setFocusOnOpen(true);
            setOpened(true);
          }}
        >
          <Pencil aria-hidden="true" />
          {t("write")}
        </Button>
      )}
      {pending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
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
      {aiAsk?.listening && !pending && body.trim() !== "" && !readOnly ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => aiAsk.ask(section.key)}
        >
          <Sparkles aria-hidden="true" className="text-ai" />
          {tCard("continueAi")}
        </Button>
      ) : null}
      {continueUrl &&
      !aiAsk?.listening &&
      !pending &&
      body.trim() !== "" &&
      !readOnly
        ? (() => {
            const href = continueUrl(section.key, label);
            return href ? (
              <Button asChild variant="outline" className="min-h-11">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  <Sparkles aria-hidden="true" className="text-ai" />
                  {tCard("continueAi")}
                  <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            ) : null;
          })()
        : null}
    </fieldset>
  );
}
