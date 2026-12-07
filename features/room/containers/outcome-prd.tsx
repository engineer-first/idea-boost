"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { type PrdResponse, PrdResponseSchema } from "@/contracts/outcome-prd";
import { type ConnectPrdDoc, usePrdDoc } from "../logic/use-prd-doc";
import { PrdConnectorGuide } from "../molecules/prd-connector-guide";
import { OutcomePrdView } from "../organisms/outcome-prd-view";

export type OutcomePrdProps = {
  roomId: string;
  /** カードを組み立てるキャンバスへの入口。キャンバスの中の PRD では渡さない。 */
  canvasHref?: string;
  /** ゲストが自分の Claude をつなぐために Google でログインする。ログイン後はこの段へ戻る。 */
  onSignIn?: () => Promise<void>;
  /** 同時に書く文書の接続。テストと stories で差し替える。 */
  connect?: ConnectPrdDoc;
};

/**
 * 成果の PRD の下書き。この成果を見られる人どうしで、同じ文を同時に書く（ADR 0042）。
 * 決めた内容・節の書き手・自分の AI の案内は REST で読み、本文は同時に書く文書から出す。
 */
export function OutcomePrd({
  roomId,
  onSignIn,
  canvasHref,
  connect,
}: OutcomePrdProps) {
  const t = useTranslations("app.outcomePrd");
  const [data, setData] = useState<PrdResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/prd`;
  const prdDoc = usePrdDoc(roomId, { connect });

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
      if (!request.signal.aborted) setData(result);
    } catch {
      if (!request.signal.aborted) setLoadError(t("loadError"));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [endpoint, t]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  return (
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
    />
  );
}
