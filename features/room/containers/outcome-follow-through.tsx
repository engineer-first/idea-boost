"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CheckIn,
  FollowThroughConflictSchema,
  type FollowThroughPlan,
  type FollowThroughResponse,
  FollowThroughResponseSchema,
  type FollowThroughSection,
} from "@/contracts/outcome-follow-through";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  buildCheckInIcs,
  CHECK_IN_RETURN_PARAM,
  checkInReturnPath,
  defaultCheckInDate,
} from "../logic/follow-through";
import {
  type FollowThroughCopyStatus,
  type FollowThroughEdit,
  OutcomeFollowThroughView,
} from "../organisms/outcome-follow-through-view";

const SECTION_KEYS = {
  steps: "steps",
  hypothesis: "hypothesis",
  "test-card": "testCard",
  learning: "learning",
  "check-in": "checkIn",
} as const satisfies Record<FollowThroughSection, keyof FollowThroughPlan>;

/** 計測するイベント名。本文は送らず、どの欄を保存したかだけを数える。 */
const SAVE_EVENTS = {
  steps: "next_step_saved",
  hypothesis: "hypothesis_saved",
  "test-card": "test_card_saved",
  learning: "learning_card_saved",
  "check-in": "check_in_saved",
} as const satisfies Record<FollowThroughSection, string>;

function sameSection(
  a: FollowThroughPlan,
  b: FollowThroughPlan,
  section: FollowThroughSection,
): boolean {
  return (
    JSON.stringify(a[SECTION_KEYS[section]]) ===
    JSON.stringify(b[SECTION_KEYS[section]])
  );
}

/** カレンダーのリンクから戻ってきたかを読み、印をアドレスから外す。 */
function consumeReturnMarker(): boolean {
  if (typeof window === "undefined") return false;
  const url = new URL(window.location.href);
  if (url.searchParams.get(CHECK_IN_RETURN_PARAM) !== "1") return false;
  url.searchParams.delete(CHECK_IN_RETURN_PARAM);
  window.history.replaceState(window.history.state, "", url);
  return true;
}

export function OutcomeFollowThrough({ roomId }: { roomId: string }) {
  const t = useTranslations("app.followThrough");
  const [data, setData] = useState<FollowThroughResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<FollowThroughSection | null>(null);
  const [saved, setSaved] = useState<FollowThroughSection | null>(null);
  const [returned, setReturned] = useState(false);
  const [copy, setCopy] = useState<FollowThroughCopyStatus>("idle");
  const [today] = useState(() => defaultCheckInDate());
  const controller = useRef<AbortController | null>(null);
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/follow-through`;
  const returnUrl =
    typeof window === "undefined"
      ? checkInReturnPath(roomId)
      : new URL(checkInReturnPath(roomId), window.location.origin).toString();

  const load = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        signal: request.signal,
      });
      if (!response.ok) throw new Error();
      const result = FollowThroughResponseSchema.parse(await response.json());
      if (!request.signal.aborted) setData(result);
    } catch {
      if (!request.signal.aborted) setError(t("loadError"));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [endpoint, t]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!consumeReturnMarker()) return;
    setReturned(true);
    void captureAnalyticsEvent("check_in_returned", {});
  }, []);

  async function post(
    edit: FollowThroughEdit,
    revision: number,
  ): Promise<Response> {
    return fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ ...edit, revision }),
    });
  }

  async function save(edit: FollowThroughEdit): Promise<boolean> {
    if (!data || saving) return false;
    const base = data;
    setSaving(edit.section);
    setSaved(null);
    setError(null);
    setNotice(null);
    try {
      let response = await post(edit, base.revision);
      if (response.status === 409) {
        const { latest } = FollowThroughConflictSchema.parse(
          await response.json(),
        );
        // ほかの人が別の欄を保存しただけなら、最新の版で 1 回だけ保存し直す。
        if (sameSection(latest.plan, base.plan, edit.section)) {
          response = await post(edit, latest.revision);
        } else {
          setData(latest);
          setNotice(t("conflict"));
          return false;
        }
        if (response.status === 409) {
          setData(
            FollowThroughConflictSchema.parse(await response.json()).latest,
          );
          setNotice(t("conflict"));
          return false;
        }
      }
      if (!response.ok) throw new Error();
      setData(FollowThroughResponseSchema.parse(await response.json()));
      setSaved(edit.section);
      void captureAnalyticsEvent(SAVE_EVENTS[edit.section], {
        section: edit.section,
      });
      return true;
    } catch {
      setError(t("saveError"));
      return false;
    } finally {
      setSaving(null);
    }
  }

  async function downloadIcs(checkIn: CheckIn) {
    if (!checkIn.date) return;
    // 押した操作の中でダウンロードを始め、日付の保存はその後に行う。
    const ics = buildCheckInIcs({
      date: checkIn.date,
      url: returnUrl,
      title: t("checkIn.icsTitle"),
      description: t("checkIn.icsDescription"),
      uid: `${crypto.randomUUID()}@idea-boost`,
    });
    const url = URL.createObjectURL(
      new Blob([ics], { type: "text/calendar;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `idea-boost-check-in-${checkIn.date}.ics`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    void captureAnalyticsEvent("check_in_scheduled", { via: "ics" });
    if (JSON.stringify(checkIn) !== JSON.stringify(data?.plan.checkIn))
      await save({ section: "check-in", value: checkIn });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(returnUrl);
      setCopy("success");
      void captureAnalyticsEvent("check_in_scheduled", { via: "link" });
    } catch {
      setCopy("failed");
    }
  }

  return (
    <OutcomeFollowThroughView
      data={data}
      loading={loading}
      error={error}
      notice={notice}
      saving={saving}
      saved={saved}
      returned={returned}
      returnUrl={returnUrl}
      defaultCheckInDate={data?.plan.checkIn.date ?? today}
      checkInCopy={copy}
      onRetry={() => void load()}
      onSave={(edit) => void save(edit)}
      onDownloadIcs={(checkIn) => void downloadIcs(checkIn)}
      onCopyLink={() => void copyLink()}
    />
  );
}
