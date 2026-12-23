"use client";

import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type * as Y from "yjs";
import { PRD_SECTION_KEYS, type PrdSectionKey } from "@/contracts/outcome-prd";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import type { PrdBoardMaterials } from "@/contracts/prd-board-materials";
import { claudeStartUrl } from "../logic/claude-start-url";
import { type DemoPrd, showsDemoPrd } from "../logic/demo-outcome";
import { useLazyModule } from "../logic/lazy-module";
import { prdBoardMaterialsText } from "../logic/prd-board-materials";
import type { SizedPrdCard } from "../logic/prd-card-size";
import type { PrdCaret } from "../logic/prd-caret";
import { useOutcomePrd } from "../logic/use-outcome-prd";
import {
  type ConnectPrdDoc,
  PRD_DOC_UNREACHABLE_MS,
  prdDocRuntime,
} from "../logic/use-prd-doc";
import {
  PrdBoardCard,
  type PrdBoardCardSection,
} from "../molecules/prd-board-card";
import { PrdSidePanel } from "../molecules/prd-side-panel";
import type { PrdView } from "../molecules/prd-view-switch";
import { outcomePrdSections } from "../organisms/outcome-prd-sections-lazy";
import { OutcomePrdView, type PrdAiAsk } from "../organisms/outcome-prd-view";
import { PrdCardDialog } from "../organisms/prd-card-dialog";

export type ContinuationPrdProps = {
  /** 元の成果。札の中身はこの成果の PRD（ADR 0052）。 */
  originRoomId: string;
  card: SizedPrdCard;
  /** いまの開き方。盤面の札・横・全画面のどれも同じ文書を開く。 */
  view: PrdView;
  onViewChange: (view: PrdView) => void;
  /** 横の欄を閉じる（盤面の札だけにする）。 */
  onCloseSide: () => void;
  /** 札の上でその場で書けるか。盤面が小さすぎる・スマホ縦では、同じ文書を読むだけにする。 */
  inlineEditable: boolean;
  /** 横に並べて開く欄を置く所（盤面の右の欄）。無ければ横には開けない。 */
  sideHost: HTMLElement | null;
  /** スマホ縦は横に並べられない。 */
  sideAvailable?: boolean;
  disabled?: boolean;
  getZoom: () => number;
  /** 盤面の拡大率。角のつまみを画面の上で同じ大きさに保つ。 */
  zoom?: number;
  onMove: (x: number, y: number) => void;
  /** 角を引いて決めた左上の位置と幅。無ければ大きさは変えられない。 */
  onResize?: (x: number, y: number, width: number) => void;
  /** 札の中身の高さ（決まった幅で組んだ大きさ）。高さは中身が決める。 */
  onHeightChange?: (height: number) => void;
  /** 押した時点の盤面の画面と投資の合計。無ければ null。 */
  materials: () => PrdBoardMaterials | null;
  /** 同時に書く文書の接続。テストと stories で差し替える。 */
  connect?: ConnectPrdDoc;
  /** 自分の AI が待ち受けていれば、その場で節の続きを頼む（ADR 0057）。 */
  ai?: PrdAiAsk;
  /** 札を選んでいるか・見出しを押して選ぶ（選んだ物から AI に頼む）。 */
  selected?: boolean;
  onSelect?: (add: boolean, keyboard: boolean) => void;
  /** 展示のデモで、まだ誰も書いていない節に入れる見本。 */
  sample?: DemoPrd | null;
};

/** 企画書の札を置くボタン：次の道の札と一区切りの窓・空いた区画・道具の列。 */
const PRD_OPENERS =
  "[data-next-path=prd], [data-area=prd], [data-prd-card-tool]";

/**
 * 札を置くボタンに触れた・移ったときに、編集の部品を先に読む。押してから札が届くまでの間も使い、書けるまでの待ちを縮める。
 * 盤面を開いただけの人には読ませない。読めなければ、札が出たときに読み直す。
 */
export function usePreloadContinuationPrd(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const events = ["pointerover", "pointerdown", "focusin", "click"] as const;
    const onIntent = (event: Event) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest(PRD_OPENERS)
      )
        return;
      prdDocRuntime.load().catch(() => {});
      outcomePrdSections.load().catch(() => {});
    };
    for (const name of events) document.addEventListener(name, onIntent, true);
    return () => {
      for (const name of events)
        document.removeEventListener(name, onIntent, true);
    };
  }, [enabled]);
}

/** 雛形で最初から入れる節と、入れる決めた内容。 */
const TEMPLATE_SECTIONS = [
  ["problem", "issue"],
  ["solution", "idea"],
] as const;

/** 文書の全部の節の本文。だれかが打つたびに変わる。 */
function useSectionBodies(doc: Y.Doc | null): Record<string, string> | null {
  const cache = useRef<{ key: string; value: Record<string, string> } | null>(
    null,
  );
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!doc) return () => {};
      doc.on("update", onChange);
      return () => doc.off("update", onChange);
    },
    [doc],
  );
  const read = useCallback(() => {
    if (!doc) return null;
    const value = Object.fromEntries(
      PRD_SECTION_KEYS.map((key) => [
        key,
        doc.getText(prdDocTextKey(key)).toString(),
      ]),
    );
    const key = JSON.stringify(value);
    // 同じ本文なら同じ物を返し、描き直しを繰り返さない。
    if (cache.current?.key !== key) cache.current = { key, value };
    return cache.current.value;
  }, [doc]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * 続きのキャンバスの PRD の札（ADR 0052）。元の成果の PRD をそのまま開く窓で、成果の画面と同じ文字が同時に動く。
 * 開き方は 3 つ：盤面の札の上でその場で・盤面の横に並べて・全画面。どれも同じ 1 つの文書と接続を使い、
 * 開き方を変えても打っていた節とカーソルの位置を保つ。まだ誰も書いていない課題・解決策には決めた内容を入れる。
 */
export function ContinuationPrd({
  originRoomId,
  card,
  view,
  onViewChange,
  onCloseSide,
  inlineEditable,
  sideHost,
  sideAvailable = true,
  disabled = false,
  getZoom,
  zoom,
  onMove,
  onResize,
  onHeightChange,
  materials,
  connect,
  ai,
  selected,
  onSelect,
  sample = null,
}: ContinuationPrdProps) {
  const t = useTranslations("app.outcomePrd");
  const tCard = useTranslations("app.prdCard");
  // 打っていた節とカーソル。開き方を変えたときだけ、新しく開いた文書へ戻す。
  // 盤面の拡大率で札が読むだけ・書けるに変わったときは戻さない（付箋を選んでいる間にカーソルを奪わない）。
  const caret = useRef<PrdCaret | null>(null);
  const [shownView, setShownView] = useState(view);
  const [restoreIn, setRestoreIn] = useState<PrdView | null>(null);
  if (view !== shownView) {
    setShownView(view);
    // 札が読むだけの大きさなら文書は触れないので、戻すのはやめる（後で拡大したときにカーソルを奪わない）。
    setRestoreIn(view === "board" && !inlineEditable ? null : view);
  }
  const onCaretChange = useCallback((next: PrdCaret) => {
    caret.current = next;
    // 戻した先で動いたら、戻すのは済んだ。
    setRestoreIn(null);
  }, []);
  const tMaterials = useTranslations("app.prdCard.materials");
  // 盤面の札を見ているだけの人は、ほかの人の「一緒に書いている人」に出さない（札で打てばカーソルで出る）。
  const { data, loading, loadError, load, write, prdDoc } = useOutcomePrd(
    originRoomId,
    { connect, reading: view !== "board" },
  );
  const editing = useLazyModule(outcomePrdSections, PRD_DOC_UNREACHABLE_MS);
  const bodies = useSectionBodies(prdDoc.doc);
  // 自分の AI が節に答えたら、節の書き手（AI の印）を読み直す。本文は文書で届いている。
  const answered = ai?.answered ?? 0;
  const seenAnswered = useRef(answered);
  useEffect(() => {
    if (answered === seenAnswered.current) return;
    seenAnswered.current = answered;
    void load();
  }, [answered, load]);

  // 雛形：版 0（まだ誰も書いていない）で、文書にも打たれていない節にだけ入れる。
  // 先に誰かが書いていれば版が違うので、サーバーが書かずに最新を返す。
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !data || !bodies || prdDoc.status !== "synced")
      return;
    seeded.current = true;
    const template: readonly (readonly [PrdSectionKey, string])[] = sample
      ? PRD_SECTION_KEYS.map((key) => [key, sample[key]])
      : TEMPLATE_SECTIONS.map(([key, source]) => [key, data.source[source]]);
    for (const [key, source] of template) {
      const body = source.trim();
      const section = data.sections.find((item) => item.key === key);
      if (!body || section?.revision !== 0 || bodies[key] !== "") continue;
      void write({ section: key, revision: 0, body });
    }
  }, [data, bodies, prdDoc.status, write, sample]);

  const sections = useMemo((): PrdBoardCardSection[] | null => {
    if (!data || !bodies) return null;
    return data.sections.map((section) => {
      const body = bodies[section.key] ?? "";
      return {
        key: section.key,
        label: t(`sections.${section.key}.label`),
        body,
        byAi: section.author === "ai" && body === section.body,
      };
    });
  }, [data, bodies, t]);

  const isSample = showsDemoPrd(sample, bodies);
  const current = materials();
  const continueAllowed =
    data?.connector !== null &&
    data?.connector !== undefined &&
    !data.connector.signInRequired;

  const sheet = (at: PrdView) => (
    <OutcomePrdView
      data={data}
      loading={loading}
      loadError={loadError}
      onRetry={() => void load()}
      doc={prdDoc.doc}
      awareness={prdDoc.awareness}
      status={prdDoc.status}
      peers={prdDoc.peers}
      onReload={() => window.location.reload()}
      materials={{
        available: current !== null,
        build: () => {
          const latest = materials();
          return latest
            ? prdBoardMaterialsText(latest, (key, values) =>
                tMaterials(key as Parameters<typeof tMaterials>[0], values),
              )
            : null;
        },
      }}
      aiAsk={ai}
      continueUrl={
        continueAllowed
          ? (_section: PrdSectionKey, label: string) =>
              claudeStartUrl(
                tCard("continuePrompt", {
                  roomId: originRoomId,
                  section: label,
                }),
              )
          : undefined
      }
      caret={restoreIn === at ? caret.current : null}
      onCaretChange={onCaretChange}
      compact={at === "board"}
      sample={isSample}
    />
  );
  // 入力欄の部品だけ読めないときも、読むだけの札は触れない案内を出さず、届いている文の一覧に任せる。
  const unavailable =
    loadError !== null ||
    prdDoc.status === "unreachable" ||
    // 横・全画面が先に読み直せていれば、こちらの読み直しを待たない。
    (editing.unavailable && outcomePrdSections.loaded() === null);
  const boardCard = (
    <PrdBoardCard
      x={card.x}
      y={card.y}
      width={card.width}
      zoom={zoom}
      sections={sections}
      unavailable={unavailable}
      readOnly={!inlineEditable}
      disabled={disabled}
      getZoom={getZoom}
      onMove={onMove}
      onResize={onResize}
      onHeightChange={onHeightChange}
      onViewChange={onViewChange}
      sideAvailable={sideAvailable}
      selected={selected}
      onSelect={onSelect}
      peers={prdDoc.peers}
      sample={isSample}
    >
      {/* 盤面が小さくて書けないときも同じ文書を出し、読むだけにする（盤面を拡大・縮小しても札の高さが変わらない）。 */}
      {/* 読み込めないときだけは、読むだけだと読み込み直せないので、札の案内に任せる。 */}
      {view === "board" && (inlineEditable || !unavailable)
        ? sheet("board")
        : null}
    </PrdBoardCard>
  );
  const side = view === "side" && sideAvailable && sideHost !== null;
  return (
    <>
      {boardCard}
      {side
        ? createPortal(
            <PrdSidePanel onViewChange={onViewChange} onClose={onCloseSide}>
              {sheet("side")}
            </PrdSidePanel>,
            sideHost,
          )
        : null}
      <PrdCardDialog
        open={view === "full"}
        onViewChange={onViewChange}
        sideAvailable={sideAvailable}
      >
        {sheet("full")}
      </PrdCardDialog>
    </>
  );
}
