"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  PrdConflictSchema,
  type PrdResponse,
  PrdResponseSchema,
  type PrdUpdate,
} from "@/contracts/outcome-prd";
import { type ConnectPrdDoc, usePrdDoc } from "./use-prd-doc";

/**
 * 成果の PRD を読む・同時に書く文書につなぐ（ADR 0042）。成果の画面と、続きのキャンバスの札（ADR 0052）が使う。
 * 決めた内容・節の書き手・自分の AI の案内は REST で読み、本文は同時に書く文書から出す。
 */
export function useOutcomePrd(
  roomId: string,
  options: {
    connect?: ConnectPrdDoc;
    /** 自分がいま PRD を開いているか（続きのキャンバスで、札を見ているだけなら false）。 */
    reading?: boolean;
  } = {},
) {
  const t = useTranslations("app.outcomePrd");
  const [data, setData] = useState<PrdResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/prd`;
  const prdDoc = usePrdDoc(roomId, {
    connect: options.connect,
    reading: options.reading,
  });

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

  /**
   * 節を版の確かめつきで書く。ほかの人が先に書いていれば書かず、最新に揃える。
   * 書けたかを返す。通信に失敗したら false。
   */
  const write = useCallback(
    async (update: PrdUpdate): Promise<boolean> => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(update),
        });
        if (response.status === 409) {
          const conflict = PrdConflictSchema.safeParse(await response.json());
          if (conflict.success) setData(conflict.data.latest);
          return false;
        }
        if (!response.ok) return false;
        const result = PrdResponseSchema.safeParse(await response.json());
        if (result.success) setData(result.data);
        return result.success;
      } catch {
        return false;
      }
    },
    [endpoint],
  );

  return { data, loading, loadError, load, write, prdDoc };
}
