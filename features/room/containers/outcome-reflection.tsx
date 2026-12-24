"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_APP_LOCALE } from "@/contracts/app-locale";
import { AppLocaleSchema } from "@/contracts/app-locale-schema";
import {
  type ReflectionContext,
  type ReflectionPrompt,
  type ReflectionRequest,
  type ReflectionResponse,
  ReflectionResponseSchema,
} from "@/contracts/outcome-reflection";
import {
  captureAiFinished,
  captureAiRequested,
} from "@/lib/analytics/ai-events";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  type AiHandoffPurpose,
  buildAiHandoffPrompt,
} from "../logic/ai-handoff";
import type { AiHandoffStatus } from "../molecules/ai-handoff-links";
import {
  OutcomeReflectionView,
  type ReflectionBusy,
  type ReflectionSection,
} from "../molecules/outcome-reflection-view";

export function OutcomeReflection({ roomId }: { roomId: string }) {
  const locale = useLocale();
  const messages = useTranslations("app.outcomeReflection");
  const [section, setSection] = useState<ReflectionSection | null>(null);
  const [data, setData] = useState<ReflectionResponse | null>(null);
  const [context, setContext] = useState<ReflectionContext>({
    audience: "",
    situation: "",
  });
  const [artifact, setArtifact] = useState("");
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<ReflectionBusy | null>(null);
  // AI に頼んで作り終えた欄。できたと知らせるのに使う。
  const [finished, setFinished] = useState<"research" | "artifact" | null>(
    null,
  );
  const [handoffPurpose, setHandoffPurpose] =
    useState<AiHandoffPurpose>("competition");
  const [handoffStatus, setHandoffStatus] = useState<AiHandoffStatus>(null);
  const [error, setError] = useState<string | null>(null);
  const [copy, setCopy] = useState<"idle" | "success" | "failed">("idle");
  const request = useRef<AbortController | null>(null);
  const copyGeneration = useRef(0);
  const inFlight = useRef(false);
  useEffect(
    () => () => {
      request.current?.abort();
      copyGeneration.current++;
    },
    [],
  );
  useEffect(() => {
    if (!data) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const remaining = data.expiresAt - Date.now();
      if (remaining <= 0) {
        request.current?.abort();
        copyGeneration.current++;
        setData(null);
        setBusy(null);
        setCopy("idle");
        setError(messages("errorViewExpired"));
      } else timer = setTimeout(check, Math.min(remaining, 2147483647));
    };
    check();
    return () => clearTimeout(timer);
  }, [data, messages]);

  async function send(
    input: ReflectionRequest | null,
  ): Promise<ReflectionResponse | undefined> {
    if (inFlight.current) return;
    inFlight.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(input?.action ?? "load");
    // AI に作らせたときだけ数える（保存済みの読み込みは数えない）。
    const feature = input ? (`outcome-${input.action}` as const) : null;
    if (feature) captureAiRequested(feature);
    if (input) setFinished(null);
    setError(null);
    setCopy("idle");
    copyGeneration.current++;
    try {
      const response = await fetch(
        `/api/completed-rooms/${encodeURIComponent(roomId)}/reflection` +
          `?locale=${locale}`,
        {
          method: input ? "POST" : "GET",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          ...(input ? { body: JSON.stringify(input) } : {}),
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        if (response.status === 401 || response.status === 404) {
          setData(null);
          throw new Error(messages("errorPermission"));
        }
        if (response.status === 409 || response.status === 429) {
          const problem = await response.json();
          throw new Error(
            typeof problem.error === "string"
              ? problem.error
              : messages("errorRefresh"),
          );
        }
        // 保存済みの手順が無いときは、残っていると言わない。
        throw new Error(
          !input
            ? messages("errorLoad")
            : data?.shared.result?.kind === "plan"
              ? messages("errorGenerate")
              : messages("errorGenerateRetry"),
        );
      }
      const result = ReflectionResponseSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      if (feature) captureAiFinished(feature, "success");
      // 準備物ごとに作った依頼文は、選び直しても残す。版が変われば古い依頼文は混ぜない。
      setData((previous) => {
        const prompts = new Map<string, ReflectionPrompt>();
        for (const item of [
          ...(previous?.prompts ?? []),
          ...result.prompts,
          ...(result.prompt ? [result.prompt] : []),
        ])
          if (item.revision === result.shared.revision)
            prompts.set(item.artifact, item);
        return {
          ...result,
          prompt:
            result.prompt?.revision === result.shared.revision
              ? result.prompt
              : null,
          prompts: [...prompts.values()],
        };
      });
      setContext(result.shared.context);
      if (data?.shared.revision !== result.shared.revision) setStep(0);
      // 問い返し（questions）が返ったときは、手順はまだできていないので知らせない。
      if (
        input?.action === "artifact" ||
        (input?.action === "research" && result.shared.result?.kind === "plan")
      )
        setFinished(input.action);
      setArtifact(
        (previous) =>
          previous ||
          result.selectedArtifact ||
          result.prompt?.artifact ||
          (result.shared.result?.kind === "plan"
            ? result.shared.result.recommendation?.name
            : "") ||
          "",
      );
      return result;
    } catch (cause) {
      if (!controller.signal.aborted && feature)
        captureAiFinished(feature, "failed");
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : messages("errorUnknown"),
        );
    } finally {
      inFlight.current = false;
      if (!controller.signal.aborted) setBusy(null);
    }
  }
  async function open(next: ReflectionSection) {
    setSection(next);
    setFinished(null);
    setHandoffStatus(null);
    setCopy("idle");
    copyGeneration.current++;
    if (!data) await send(null);
  }
  async function updateResearch() {
    setConfirming(false);
    const result = await send({
      action: "research",
      revision: data?.shared.revision ?? 0,
      context,
    });
    if (result) {
      setEditing(false);
      setConfirming(false);
      setStep(0);
    }
  }
  const shared = data?.shared;
  const handoffPrompt = useMemo(
    () =>
      shared
        ? buildAiHandoffPrompt(
            handoffPurpose,
            shared,
            AppLocaleSchema.catch(DEFAULT_APP_LOCALE).parse(locale),
          )
        : null,
    [shared, handoffPurpose, locale],
  );
  async function copyPrompt() {
    const text = data?.prompts.find(
      (item) => item.artifact === artifact.trim(),
    )?.content;
    if (!text) return;
    const generation = ++copyGeneration.current;
    try {
      await navigator.clipboard.writeText(text);
      if (generation === copyGeneration.current) setCopy("success");
    } catch {
      if (generation === copyGeneration.current) setCopy("failed");
    }
  }
  return (
    <OutcomeReflectionView
      section={section}
      data={data}
      context={context}
      artifact={artifact}
      step={step}
      editing={editing}
      confirming={confirming}
      busy={busy}
      finished={finished}
      error={error}
      copy={copy}
      handoffPurpose={handoffPurpose}
      handoffPrompt={handoffPrompt}
      handoffStatus={handoffStatus}
      onHandoffPurpose={(purpose) => {
        setHandoffPurpose(purpose);
        setHandoffStatus(null);
      }}
      onHandoff={(target, service, delivery, text) => {
        // リンクを開くのと同じ操作の中でコピーする。文を渡せない行き先では貼り付けてもらう。
        setHandoffStatus({ service, delivery, copied: true });
        void captureAnalyticsEvent("ai_handoff_opened", {
          purpose: target,
          service,
          delivery,
        });
        navigator.clipboard?.writeText(text).catch(() => {
          setHandoffStatus({ service, delivery, copied: false });
        });
      }}
      onOpen={(next) => void open(next)}
      onClose={() => {
        setSection(null);
        setHandoffStatus(null);
        setEditing(false);
        setCopy("idle");
        copyGeneration.current++;
      }}
      onRefresh={() => void send(null)}
      onStep={setStep}
      onContext={(field, value) =>
        setContext((previous) => ({ ...previous, [field]: value }))
      }
      onEdit={() => {
        setContext(data?.shared.context ?? { audience: "", situation: "" });
        setEditing(true);
      }}
      onCancelEdit={() => setEditing(false)}
      onResearch={() => {
        if (data?.shared.revision) setConfirming(true);
        else void updateResearch();
      }}
      onConfirm={() => void updateResearch()}
      onConfirming={setConfirming}
      onArtifact={(value) => {
        copyGeneration.current++;
        setArtifact(value);
        setCopy("idle");
        setHandoffStatus(null);
      }}
      onGenerate={(regenerate) => {
        if (data)
          void send({
            action: "artifact",
            revision: data.shared.revision,
            artifact: artifact.trim(),
            ...(regenerate ? { regenerate: true as const } : {}),
          });
      }}
      onCopy={() => void copyPrompt()}
    />
  );
}
