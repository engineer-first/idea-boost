"use client";

import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { Button } from "@/components/ui/button";
import type { AiRequestStatus } from "@/contracts/ai-requests";
import type { PrdResponse, PrdSectionKey } from "@/contracts/outcome-prd";
import { MemberColorChip } from "@/features/room-members";
import { cn } from "@/lib/utils";
import { useLazyModule } from "../logic/lazy-module";
import type { PrdCaret } from "../logic/prd-caret";
import {
  PRD_DOC_UNREACHABLE_MS,
  type PrdDocStatus,
  type PrdPeer,
} from "../logic/use-prd-doc";
import { DemoSampleMark } from "../molecules/demo-sample-mark";
import { outcomePrdSections } from "./outcome-prd-sections-lazy";
import styles from "./outcome-prd-view.module.css";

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
  /** 開いた直後に戻す、別の開き方で打っていた節とカーソル。 */
  caret?: PrdCaret | null;
  /** 打っている節とカーソルが動くたびに知らせる。 */
  onCaretChange?: (caret: PrdCaret) => void;
  /** 盤面の札の中に置く。余白と文字を詰める。 */
  compact?: boolean;
  /** 展示のデモの見本の文が残っている。盤面の札では、札の見出しが印を出す。 */
  sample?: boolean;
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

/**
 * 成果から書き起こす PRD。この成果を見られる人どうしで、同じ文を同時に書く 1 枚の文書。
 * 節の名前は見出しだけにし、どの節もそのまま打てる。打った文字はすぐ届くので保存のボタンは無い。
 * 相手のカーソルと名前は入力欄の中に出る。盤面の札・横・全画面のどれもこの描き方を使う。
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
  materials,
  continueUrl,
  aiAsk,
  caret,
  onCaretChange,
  compact = false,
  sample = false,
}: OutcomePrdViewProps) {
  const t = useTranslations("app.outcomePrd");
  // 節の入力欄の部品。文書がそろっても、部品が届くまでは入力欄を出さない。
  const { value: editing, unavailable } = useLazyModule(
    outcomePrdSections,
    PRD_DOC_UNREACHABLE_MS,
  );
  const shownStatus: PrdDocStatus =
    !editing && unavailable && status !== "closed" ? "unreachable" : status;
  // 一度もそろっていない間（connecting・unreachable）は入力欄を出さない。
  // サーバーが閉じた後は、届いていた本文を読めるまま残す。
  const ready =
    data !== null &&
    doc !== null &&
    editing !== null &&
    shownStatus !== "connecting" &&
    shownStatus !== "unreachable";
  return (
    <div
      className={cn(styles.root, compact ? "space-y-3" : "space-y-4")}
      data-compact={compact}
    >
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
      {shownStatus === "closed" || shownStatus === "unreachable" ? (
        <div className="space-y-2 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text">
          <p role="alert">
            {shownStatus === "closed" ? t("closed") : t("unreachable")}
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
        {shownStatus === "offline" ? t("offline") : ""}
      </p>
      {shownStatus === "offline" ? (
        <p
          aria-hidden="true"
          className="flex items-start gap-2 rounded-lg bg-warning-soft px-4 py-3 text-base text-warning"
        >
          <CloudOff className="mt-1 size-4 shrink-0" />
          {t("offline")}
        </p>
      ) : null}
      {ready ? (
        <>
          {sample && !compact ? <DemoSampleMark /> : null}
          {peers.length > 0 ? (
            <ul
              aria-label={t("peers")}
              className="flex flex-wrap gap-x-4 gap-y-1"
            >
              {peers.map((peer) => (
                <li
                  key={peer.clientId}
                  className="inline-flex min-h-8 items-center gap-2 text-sm text-muted-foreground"
                >
                  {peer.colorId ? (
                    <MemberColorChip color={peer.colorId} />
                  ) : null}
                  {peer.name}
                </li>
              ))}
            </ul>
          ) : null}
          <editing.OutcomePrdSections
            data={data}
            doc={doc}
            awareness={awareness}
            readOnly={shownStatus === "closed"}
            materials={materials}
            continueUrl={continueUrl}
            aiAsk={aiAsk}
            caret={caret}
            onCaretChange={onCaretChange}
          />
        </>
      ) : (loading ||
          shownStatus === "connecting" ||
          (!editing && !unavailable && shownStatus !== "unreachable")) &&
        !loadError ? (
        <p role="status" className="text-base text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
    </div>
  );
}
