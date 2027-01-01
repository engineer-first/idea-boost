"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { RoomSetup } from "@/contracts/room-setup";
import type { SavedRoomFlow } from "@/contracts/saved-room-flows";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  deleteSavedRoomFlow,
  loadSavedRoomFlows,
  saveRoomFlow,
} from "../logic/saved-room-flow-actions";
import { RoomSetupBuilder } from "../molecules/room-setup-builder";
import { SaveRoomFlowField } from "../molecules/save-room-flow-field";
import { SavedRoomFlowList } from "../molecules/saved-room-flow-list";
import styles from "./saved-room-flows.module.css";

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; flows: SavedRoomFlow[] };

// ホームの「自分でカスタマイズ」を開いたときに、本人が残した流れを読んで並べる。
// href は組み立ての画面。画面（app/）が渡し、流れの ID を添えて移る。
export function SavedRoomFlows({
  currentUserId,
  href,
}: {
  currentUserId: string;
  href: string;
}) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const actor = useRef(currentUserId);
  actor.current = currentUserId;
  useEffect(() => {
    const principal = currentUserId;
    setLoad({ kind: "loading" });
    loadSavedRoomFlows(principal)
      .then((result) => {
        if (actor.current !== principal) return;
        setLoad(
          result.ok
            ? { kind: "ready", flows: result.flows }
            : { kind: "failed" },
        );
      })
      .catch(() => {
        if (actor.current === principal) setLoad({ kind: "failed" });
      });
  }, [currentUserId]);
  if (load.kind === "loading") return null;
  return (
    <SavedRoomFlowList
      flows={load.kind === "ready" ? load.flows : []}
      loadFailed={load.kind === "failed"}
      hrefOf={(flow) => `${href}?flow=${flow.id}`}
    />
  );
}

// 「自分でカスタム」の組み立ての欄。下に、名前をつけて残す欄を置く。
export function RoomFlowBuilder({
  currentUserId,
  initial,
}: {
  currentUserId: string;
  initial: RoomSetup;
}) {
  // 残せたと分かるまで同じ値を送り、応答を失って押し直しても 2 つ残さない。
  const operationId = useRef<string>(undefined);
  return (
    <RoomSetupBuilder
      name="setup"
      initial={initial}
      footer={(setup) => (
        <SaveRoomFlowField
          setupKey={JSON.stringify(setup)}
          onSave={async (name) => {
            operationId.current ??= crypto.randomUUID();
            const result = await saveRoomFlow({
              expectedPrincipal: currentUserId,
              operationId: operationId.current,
              name,
              setup,
            });
            // 残せたことだけを数える。名前や設定は送らない。
            if (result.ok) {
              operationId.current = undefined;
              void captureAnalyticsEvent("room_flow_saved", {});
            }
            return result;
          }}
        />
      )}
    />
  );
}

// 残した流れから組み立てているときに、どれをもとにしているかを示し、その流れを消せるようにする。
// 消しても組み立て中の設定はそのまま残し、画面は読み直さずに URL から流れの ID だけを外す。
export function SavedRoomFlowBase({
  currentUserId,
  flow,
}: {
  currentUserId: string;
  flow: Pick<SavedRoomFlow, "id" | "name">;
}) {
  const t = useTranslations("app.homeFlow.savedBase");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [deleted, setDeleted] = useState(false);
  const deletedRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (deleted) deletedRef.current?.focus();
  }, [deleted]);

  async function remove() {
    setPending(true);
    setError(undefined);
    try {
      const result = await deleteSavedRoomFlow({
        expectedPrincipal: currentUserId,
        id: flow.id,
      });
      if (result.ok) {
        const url = new URL(window.location.href);
        url.searchParams.delete("flow");
        window.history.replaceState(null, "", url);
        setOpen(false);
        setDeleted(true);
        return;
      }
      setError(result.error);
    } catch {
      setError(t("failed"));
    }
    setPending(false);
  }

  if (deleted)
    return (
      <p ref={deletedRef} role="status" tabIndex={-1} className={styles.lead}>
        {t("deleted", { name: flow.name })}
      </p>
    );
  return (
    <div className={styles.base}>
      <p className={styles.lead}>{t("lead", { name: flow.name })}</p>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (!next) setError(undefined);
        }}
      >
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-3 text-base text-muted-foreground"
          >
            {t("delete")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="leading-snug">
              {t("confirm", { name: flow.name })}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-pretty leading-relaxed">
              {t("confirmLead")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={pending}>
              {t("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={(event) => {
                // 消し終わるまで閉じない。
                event.preventDefault();
                void remove();
              }}
            >
              {pending && <Spinner />}
              {t("confirmDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
