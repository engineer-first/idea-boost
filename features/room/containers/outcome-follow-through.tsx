"use client";

import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type CheckIn,
  FOLLOW_THROUGH_SECTION_KEYS,
  FollowThroughConflictSchema,
  type FollowThroughPlan,
  type FollowThroughResponse,
  FollowThroughResponseSchema,
  type FollowThroughSection,
  type NextStep,
  type PremortemReason,
} from "@/contracts/outcome-follow-through";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  applyNextStepChange,
  buildCheckInIcs,
  checkInReturnPath,
  defaultCheckInDate,
  type NextStepChange,
} from "../logic/follow-through";
import {
  type AssumptionChange,
  applyAssumptionChange,
  applyPremortemChange,
  type PremortemChange,
} from "../logic/follow-through-tools";
import { createStoryboardPng } from "../logic/storyboard-png";
import {
  type FollowThroughCopyStatus,
  type FollowThroughEdit,
  type FollowThroughFeedback,
  OutcomeFollowThroughView,
} from "../organisms/outcome-follow-through-view";

/** 保存を数えるイベント名。本文は送らず、どの欄を保存したか（section）だけを数える。
 * 欄ごとに分けていた（next_step_saved など）が、どれも使われ方が少ないので 1 つにまとめた。 */
const SAVE_EVENT = "follow_through_saved";

function sameSection(
  a: FollowThroughPlan,
  b: FollowThroughPlan,
  section: FollowThroughSection,
): boolean {
  return (
    JSON.stringify(a[FOLLOW_THROUGH_SECTION_KEYS[section]]) ===
    JSON.stringify(b[FOLLOW_THROUGH_SECTION_KEYS[section]])
  );
}

type Attempt =
  | { kind: "saved"; value: FollowThroughResponse }
  | { kind: "conflict"; latest: FollowThroughResponse };

export type OutcomeFollowThroughProps = {
  roomId: string;
  /** 読み込んだ・保存した次の一歩とその版。成果の「テキストを保存」「成果をコピー」の文に入れるために親へ渡す。 */
  onStepsChange?: (steps: readonly NextStep[], revision: number) => void;
  /** カレンダーの予定から戻ってきた（盤面が成果の URL の印を預かって渡す）。 */
  returned?: boolean;
  /** 閉じても中身を外さない欄に入れるとき、欄が開いているか。開き直すと、ほかの人の変更を読み直す。 */
  open?: boolean;
};

export function OutcomeFollowThrough({
  roomId,
  onStepsChange,
  returned = false,
  open = true,
}: OutcomeFollowThroughProps) {
  const t = useTranslations("app.followThrough");
  const [data, setData] = useState<FollowThroughResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FollowThroughFeedback>(null);
  const [saving, setSaving] = useState<FollowThroughSection | null>(null);
  const [copy, setCopy] = useState<FollowThroughCopyStatus>("idle");
  const [storyboardExportFailed, setStoryboardExportFailed] = useState(false);
  const [today] = useState(() => defaultCheckInDate());
  const controller = useRef<AbortController | null>(null);
  // 状態の更新を待たずに二重の保存を止め、最新の値を読む。
  const latest = useRef<FollowThroughResponse | null>(null);
  const busy = useRef(false);
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/follow-through`;
  const returnUrl =
    typeof window === "undefined"
      ? checkInReturnPath(roomId)
      : new URL(checkInReturnPath(roomId), window.location.origin).toString();

  const accept = useCallback((value: FollowThroughResponse) => {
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
      const result = FollowThroughResponseSchema.parse(await response.json());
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

  const wasOpen = useRef(open);
  useEffect(() => {
    const reopened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!reopened || !latest.current) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch(endpoint, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const result = FollowThroughResponseSchema.parse(await response.json());
        // 読み直している間に自分が保存していたら、古い結果では戻さない。
        if (
          !request.signal.aborted &&
          !busy.current &&
          result.revision > (latest.current?.revision ?? 0)
        )
          accept(result);
      } catch {
        // 読めなければ、出ている内容をそのままにする。
      }
    })();
    return () => request.abort();
  }, [open, endpoint, accept]);

  // 一歩が画面に出た時点で「成果をコピー」の文にも入っているよう、描画の前に渡す。
  useLayoutEffect(() => {
    if (data) onStepsChange?.(data.plan.steps, data.revision);
  }, [data, onStepsChange]);

  useEffect(() => {
    if (returned) void captureAnalyticsEvent("check_in_returned", {});
  }, [returned]);

  async function post(
    edit: FollowThroughEdit,
    revision: number,
  ): Promise<Attempt> {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ ...edit, revision }),
    });
    if (response.status === 409)
      return {
        kind: "conflict",
        latest: FollowThroughConflictSchema.parse(await response.json()).latest,
      };
    if (!response.ok) throw new Error();
    return {
      kind: "saved",
      value: FollowThroughResponseSchema.parse(await response.json()),
    };
  }

  /**
   * 1 枚のカードを保存する。build は最新の内容からそのカードの値を作る。
   * 版が重なったら、retry が許す場合だけ最新の版で 1 回だけ作り直して保存する。
   */
  async function run(
    section: FollowThroughSection,
    build: (current: FollowThroughResponse) => FollowThroughEdit | null,
    retry: (
      base: FollowThroughResponse,
      next: FollowThroughResponse,
    ) => boolean,
  ): Promise<boolean> {
    const base = latest.current;
    if (!base || busy.current) return false;
    const first = build(base);
    if (!first) return false;
    busy.current = true;
    setSaving(section);
    setFeedback(null);
    try {
      let attempt = await post(first, base.revision);
      if (attempt.kind === "conflict") {
        const next = attempt.latest;
        const allowed = retry(base, next);
        const again = allowed ? build(next) : null;
        if (!again) {
          // 最新を見せる。書きかけはカードが残し、重なったことを知らせる。
          accept(next);
          // 当て直す操作なのに当てられなかった（消された一歩など）ときは、そのことを知らせる。
          if (allowed) setFeedback({ section, kind: "outdated" });
          return false;
        }
        attempt = await post(again, next.revision);
        if (attempt.kind === "conflict") {
          accept(attempt.latest);
          setFeedback({ section, kind: "error" });
          return false;
        }
      }
      accept(attempt.value);
      setFeedback({ section, kind: "saved" });
      void captureAnalyticsEvent(SAVE_EVENT, { section });
      return true;
    } catch {
      setFeedback({ section, kind: "error" });
      return false;
    } finally {
      busy.current = false;
      setSaving(null);
    }
  }

  function save(edit: FollowThroughEdit): Promise<boolean> {
    // 同じカードをほかの人が先に変えていたら上書きしない。別のカードだけなら保存し直す。
    return run(
      edit.section,
      () => edit,
      (base, next) => sameSection(base.plan, next.plan, edit.section),
    );
  }

  function changeStep(change: NextStepChange): Promise<boolean> {
    // 一歩は id ごとに独立しているので、重なっても最新の一覧へ当て直す。
    return run(
      "steps",
      (current) => {
        const value = applyNextStepChange(current.plan.steps, change);
        return value ? { section: "steps", value } : null;
      },
      () => true,
    );
  }

  function changeAssumption(change: AssumptionChange): Promise<boolean> {
    return run(
      "assumptions",
      (current) => {
        const value = applyAssumptionChange(current.plan.assumptions, change);
        return value ? { section: "assumptions", value } : null;
      },
      () => true,
    );
  }

  function changePremortem(change: PremortemChange): Promise<boolean> {
    return run(
      "premortem",
      (current) => {
        const value = applyPremortemChange(current.plan.premortem, change);
        return value ? { section: "premortem", value } : null;
      },
      () => true,
    );
  }

  /** プレモーテムの理由を、まだ置いていない前提として前提マップに入れる。 */
  function premortemToAssumption(reason: PremortemReason): Promise<boolean> {
    const id = crypto.randomUUID();
    return run(
      "assumptions",
      (current) => {
        if (
          current.plan.assumptions.items.some(
            (item) => item.fromPremortem === reason.id,
          )
        )
          return null;
        const value = applyAssumptionChange(current.plan.assumptions, {
          kind: "add",
          item: {
            id,
            text: reason.text,
            importance: null,
            evidence: null,
            fromPremortem: reason.id,
          },
        });
        return value ? { section: "assumptions", value } : null;
      },
      () => true,
    );
  }

  /** 最初に試す前提を、テストカードの「一番危うい前提」にする。ほかの欄は最新のまま。 */
  function copyToTestCard(text: string): Promise<boolean> {
    return run(
      "test-card",
      (current) => ({
        section: "test-card",
        value: { ...current.plan.testCard, assumption: text },
      }),
      () => true,
    );
  }

  async function exportStoryboard(panels: string[]) {
    setStoryboardExportFailed(false);
    try {
      const idea = latest.current?.source.idea.trim();
      const blob = await createStoryboardPng({
        title: idea
          ? t("storyboard.imageTitle", { idea })
          : t("storyboard.imageUntitled"),
        panels,
        panelLabel: (n) => t("storyboard.panel", { n }),
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "idea-boost-storyboard.png";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      void captureAnalyticsEvent("storyboard_exported", {});
    } catch (error) {
      console.error("[ストーリーボードの画像の書き出しに失敗]", error);
      setStoryboardExportFailed(true);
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
    if (
      JSON.stringify(checkIn) !== JSON.stringify(latest.current?.plan.checkIn)
    )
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
      loadError={loadError}
      feedback={feedback}
      saving={saving}
      returned={returned}
      returnUrl={returnUrl}
      // 既定の日は保存した日で変えない。変えると、触っていない欄を書きかけと見誤る。
      defaultCheckInDate={today}
      checkInCopy={copy}
      onRetry={() => void load()}
      onSave={save}
      onStepChange={changeStep}
      onDownloadIcs={(checkIn) => void downloadIcs(checkIn)}
      onCopyLink={() => void copyLink()}
      onAssumptionChange={changeAssumption}
      onCopyToTestCard={copyToTestCard}
      onPremortemChange={changePremortem}
      onPremortemToAssumption={premortemToAssumption}
      onExperimentDrafted={(method) =>
        void captureAnalyticsEvent("experiment_drafted", { method })
      }
      storyboardExportFailed={storyboardExportFailed}
      onExportStoryboard={(panels) => void exportStoryboard(panels)}
    />
  );
}
