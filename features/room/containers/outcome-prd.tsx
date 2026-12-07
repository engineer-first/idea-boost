"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  PrdConflictSchema,
  type PrdResponse,
  PrdResponseSchema,
  type PrdSectionKey,
} from "@/contracts/outcome-prd";
import { PrdConnectorGuide } from "../molecules/prd-connector-guide";
import {
  OutcomePrdView,
  type PrdFeedback,
} from "../organisms/outcome-prd-view";

export type OutcomePrdProps = {
  roomId: string;
  /** 書きかけをタブに残すときの持ち主。無ければ残さない（同じタブでほかの人に見せない）。 */
  userId?: string;
  /** カードを組み立てるキャンバスへの入口。キャンバスの中の PRD では渡さない。 */
  canvasHref?: string;
  /** ゲストが自分の Claude をつなぐために Google でログインする。ログイン後はこの段へ戻る。 */
  onSignIn?: () => Promise<void>;
};

/** 成果の PRD の下書きを読み、節ごとに保存する。版が重なったら最新を見せ、上書きは人に任せる。 */
export function OutcomePrd({
  roomId,
  userId,
  onSignIn,
  canvasHref,
}: OutcomePrdProps) {
  const t = useTranslations("app.outcomePrd");
  const [data, setData] = useState<PrdResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<PrdSectionKey | null>(null);
  const [feedback, setFeedback] = useState<PrdFeedback>(null);
  const controller = useRef<AbortController | null>(null);
  // 状態の更新を待たずに二重の保存を止め、最新の版を読む。
  const latest = useRef<PrdResponse | null>(null);
  const busy = useRef(false);
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/prd`;

  const accept = useCallback((value: PrdResponse) => {
    latest.current = value;
    setData(value);
  }, []);

  const load = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        signal: request.signal,
      });
      if (!response.ok) throw new Error();
      const result = PrdResponseSchema.parse(await response.json());
      if (!request.signal.aborted) accept(result);
    } catch {
      if (!request.signal.aborted) setLoadError(t("loadError"));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [endpoint, t, accept]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  async function save(section: PrdSectionKey, body: string) {
    const current = latest.current?.sections.find(
      (item) => item.key === section,
    );
    if (!current || busy.current) return;
    busy.current = true;
    setSaving(section);
    setFeedback(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        // 画面に出している最新の版で保存する。重なっていれば 409 で最新が返る。
        body: JSON.stringify({ section, revision: current.revision, body }),
      });
      if (response.status === 409) {
        // 最新を見せる。書きかけは節の form が残し、重なったことを知らせる。
        accept(PrdConflictSchema.parse(await response.json()).latest);
        return;
      }
      if (!response.ok) throw new Error();
      accept(PrdResponseSchema.parse(await response.json()));
      setFeedback({ section, kind: "saved" });
    } catch {
      setFeedback({ section, kind: "error" });
    } finally {
      busy.current = false;
      setSaving(null);
    }
  }

  return (
    <OutcomePrdView
      data={data}
      loading={loading}
      loadError={loadError}
      saving={saving}
      feedback={feedback}
      onRetry={() => void load()}
      onSave={(section, body) => void save(section, body)}
      canvasHref={canvasHref}
      guide={
        data?.connector ? (
          <PrdConnectorGuide
            url={data.connector.url}
            roomId={roomId}
            signInRequired={data.connector.signInRequired}
            onSignIn={onSignIn}
          />
        ) : undefined
      }
      draftKey={userId ? `idea-boost:prd-draft:${userId}:${roomId}` : undefined}
    />
  );
}
