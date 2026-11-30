"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppLocaleSchema, DEFAULT_APP_LOCALE } from "@/contracts/app-locale";
import {
  type ReflectionContext,
  type ReflectionRequest,
  type ReflectionResponse,
  ReflectionResponseSchema,
} from "@/contracts/outcome-reflection";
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

/** この画面から送る要求。競合調査は外部 AI へ直接渡すので、サーバーには頼まない。 */
type OutcomeReflectionRequest = Exclude<
  ReflectionRequest,
  { action: "competition" }
>;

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
    input: OutcomeReflectionRequest | null,
  ): Promise<ReflectionResponse | undefined> {
    if (inFlight.current) return;
    inFlight.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(input?.action ?? "load");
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
        throw new Error(
          input ? messages("errorGenerate") : messages("errorLoad"),
        );
      }
      const result = ReflectionResponseSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      setData((previous) => ({
        ...result,
        prompt:
          result.prompt &&
          result.prompt.revision === result.shared.revision &&
          (!artifact.trim() || result.prompt.artifact === artifact.trim())
            ? result.prompt
            : null,
        competitionPrompt:
          result.competitionPrompt ??
          (previous?.shared.revision === result.shared.revision
            ? previous.competitionPrompt
            : null),
      }));
      setContext(result.shared.context);
      if (data?.shared.revision !== result.shared.revision) setStep(0);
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
    const text = data?.prompt?.content;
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
        setData((previous) =>
          previous ? { ...previous, prompt: null } : null,
        );
      }}
      onGenerate={() => {
        if (data)
          void send({
            action: "artifact",
            revision: data.shared.revision,
            artifact: artifact.trim(),
          });
      }}
      onCopy={() => void copyPrompt()}
    />
  );
}
