"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronsRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  arrangeCards,
  type CardSet,
  createCardSetPng,
} from "../logic/card-set-image";
import {
  CERTIFICATE_SIZE,
  type CertificateContent,
} from "../logic/certificate-image";
import {
  DECIDED_CARD_GEOMETRY,
  type DecidedCardContent,
  type DecidedCardShape,
  paintDecidedCard,
} from "../logic/decided-card-image";
import {
  animate,
  attachTilt,
  burstSparks,
  type GatherNote,
  gatherNotes,
  prefersReducedMotion,
  wait,
} from "../logic/decided-card-motion";
import { canUseShareSheet } from "../logic/decided-card-share";
import { CertificateCard } from "./certificate-card";
import { DecidedCardShare } from "./decided-card-share";
import styles from "./decided-card-show.module.css";

// gather: 盤面の付箋が集まる / pack: 封を切るのを待つ / tearing: 開いていく / card: カードを触れる。
type Stage = "gather" | "pack" | "tearing" | "card";

// これより狭い画面では、縦のカードにして字を小さくしない。
const PORTRAIT_BELOW = 640;
// ここまでなぞれば、残りは開く。
const TEAR_AT = 0.86;
const CHIP_LIMIT = 24;
const MAX_SCALE = 1.15;
// カードと操作の間、画面の縁との間。
const ACTIONS_GAP = 28;
const EDGE = 20;

/** 画面の大きさから、カードの倍率と置き場所を決める。選び直しても操作の位置は動かさない。 */
function layoutStage(shape: DecidedCardShape) {
  const { innerWidth, innerHeight } = window;
  // 選び方・シェアと「次へ」・知らせの高さ。共有シートの無い狭い画面では、ボタンが折り返す。
  const actions = shape === "portrait" && !canUseShareSheet() ? 280 : 156;
  const room = {
    width: Math.min(innerWidth - EDGE * 2, 1000),
    height: Math.max(220, innerHeight - actions - ACTIONS_GAP - EDGE * 2),
  };
  const scale = Math.min(
    MAX_SCALE,
    room.width / CERTIFICATE_SIZE.width,
    room.height / CERTIFICATE_SIZE.height,
  );
  const both = arrangeCards(room, shape, MAX_SCALE);
  const idea = DECIDED_CARD_GEOMETRY[shape];
  const height = Math.max(
    CERTIFICATE_SIZE.height * scale,
    Math.abs(both.certificate.y - both.idea.y) +
      ((CERTIFICATE_SIZE.height + idea.height) / 2) * both.scale,
  );
  const top = Math.max(
    EDGE,
    (innerHeight - height - ACTIONS_GAP - actions) / 2,
  );
  return {
    scale,
    both,
    centerY: top + height / 2,
    actionsY: top + height + ACTIONS_GAP,
  };
}

export type DecidedCardShowProps = {
  idea: string;
  /** ルームのテーマ。 */
  theme: string | null;
  /** 参加した人数（AI の席は数えない）。 */
  memberCount: number;
  /** 盤面の付箋の色と、決めた 1 枚。名前は受け取らない。 */
  notes: readonly GatherNote[];
  /** 見終わって盤面へ進む。 */
  onDone: () => void;
};

function formatDate(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join(".");
}

/**
 * アイデアが決まって完了した瞬間に、全員の画面で始まる見せ場（ADR 0072）。
 * 盤面の付箋が集まってパックになり、封を切ると、やりきった証明書が出る。開けるのは各自。
 * アイデアのカードは、本人が「アイデアも一緒に」を選んだ時だけ並べて出す。
 */
export function DecidedCardShow(props: DecidedCardShowProps) {
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DecidedCardStage {...props} />
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// Portal は中身を 1 拍遅れて描くので、要素を測って動かす部分は Portal の中の部品に分ける。
function DecidedCardStage({
  idea,
  theme,
  memberCount,
  notes,
  onDone,
}: DecidedCardShowProps) {
  const t = useTranslations("app.decidedCard");
  const tNote = useTranslations("app.boardStickyNote");
  const [reduced] = useState(prefersReducedMotion);
  const [stage, setStage] = useState<Stage>(reduced ? "card" : "gather");
  const [shape] = useState<DecidedCardShape>(() =>
    window.innerWidth < PORTRAIT_BELOW ? "portrait" : "landscape",
  );
  const [date] = useState(() => formatDate(new Date()));
  // 始まった時の盤面で作る。見ている間に届いた変更で、カードの中身を変えない。
  const [source] = useState({ idea, theme, memberCount, notes });
  const cards = useMemo<{
    certificate: CertificateContent;
    idea: DecidedCardContent;
  }>(() => {
    const meta = [
      ...(source.memberCount > 1
        ? [t("people", { count: source.memberCount })]
        : []),
      ...(source.notes.length > 1
        ? [t("notes", { count: source.notes.length })]
        : []),
      date,
    ];
    return {
      certificate: {
        label: t("certificateLabel"),
        title: t("certificateTitle"),
        kind: t("certificateKind"),
        meta,
        noteColors: source.notes.map((note) => note.color),
      },
      idea: {
        idea: source.idea,
        theme: source.theme,
        meta,
        color: source.notes.find((note) => note.decided)?.color ?? "#FFE86D",
        stamp: tNote("decision"),
      },
    };
  }, [source, date, t, tNote]);
  // アイデアを見せたくない人が多いので、証明書だけから始める。
  const [withIdea, setWithIdea] = useState(false);

  const backdropRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const flushRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ideaSlotRef = useRef<HTMLDivElement>(null);
  const ideaCardRef = useRef<HTMLDivElement>(null);
  const ideaCanvasRef = useRef<HTMLCanvasElement>(null);
  const packRef = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLSpanElement>(null);
  const lightRef = useRef<HTMLSpanElement>(null);
  const cutRef = useRef(0);
  const dragRef = useRef<number | null>(null);
  const tornRef = useRef(false);
  const openedRef = useRef(false);
  const aliveRef = useRef(true);

  const [layout] = useState(() => layoutStage(shape));
  const width = CERTIFICATE_SIZE.width * layout.scale;
  const height = CERTIFICATE_SIZE.height * layout.scale;
  const ideaSize = DECIDED_CARD_GEOMETRY[shape];

  const flash = useCallback((peak: number, duration: number) => {
    if (flushRef.current)
      void animate(
        flushRef.current,
        [{ opacity: 0 }, { opacity: peak, offset: 0.25 }, { opacity: 0 }],
        { duration, easing: "ease-out" },
      );
  }, []);

  const showCard = useCallback((via: "tear" | "skip" | "reduced") => {
    if (openedRef.current) return;
    openedRef.current = true;
    void captureAnalyticsEvent("decided_card_opened", { via });
    setStage("card");
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (reduced) showCard("reduced");
  }, [reduced, showCard]);

  // アイデアのカードは、選ぶ前に描いておく。選んだ時に待たせない。
  const opened = stage === "card";
  useEffect(() => {
    const canvas = ideaCanvasRef.current;
    if (!opened || !canvas) return;
    const scale =
      layout.both.scale *
      Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    paintDecidedCard(canvas, cards.idea, shape, scale).catch(
      (error: unknown) => {
        console.error("[カードの描画失敗]", error);
      },
    );
  }, [opened, cards, shape, layout]);

  // 外へ出す画像は、共有シート・コピーを押した操作の中で始められるよう先に作る。描く重さが
  // 集まる動きにかからないよう、パックが落ち着いてから作る。選び方ごとに 1 枚だけ作って使い回す。
  const [images, setImages] = useState<{
    certificate?: Blob | "failed";
    withIdea?: Blob | "failed";
  }>({});
  const startedRef = useRef(new Set<keyof typeof images>());
  useEffect(() => {
    if (stage === "gather" || stage === "tearing") return;
    const key = withIdea ? "withIdea" : "certificate";
    const set: CardSet = {
      certificate: cards.certificate,
      idea: withIdea ? cards.idea : null,
    };
    const timer = setTimeout(
      () => {
        if (startedRef.current.has(key)) return;
        startedRef.current.add(key);
        createCardSetPng(set, shape).then(
          (image) => setImages((made) => ({ ...made, [key]: image })),
          (error: unknown) => {
            console.error("[カードの画像の生成失敗]", error);
            setImages((made) => ({ ...made, [key]: "failed" }));
          },
        );
      },
      stage === "pack" ? 700 : 0,
    );
    return () => clearTimeout(timer);
  }, [stage, cards, shape, withIdea]);
  const image = (withIdea ? images.withIdea : images.certificate) ?? null;

  // 集まる → パックになる。
  useEffect(() => {
    if (stage !== "gather" || !layerRef.current || !backdropRef.current) return;
    let cancelled = false;
    void animate(backdropRef.current, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 900,
      easing: "ease-in-out",
    });
    const gathering = gatherNotes(
      layerRef.current,
      source.notes,
      styles.note ?? "",
      layout.centerY,
    );
    void gathering.finished.then(() => {
      if (!cancelled) setStage("pack");
    });
    return () => {
      cancelled = true;
      gathering.cancel();
    };
  }, [stage, source, layout]);

  useEffect(() => {
    if (stage !== "pack" || !packRef.current) return;
    const pack = packRef.current;
    flash(1, 900);
    if (layerRef.current) burstSparks(layerRef.current, styles.spark ?? "", 22);
    void animate(
      pack,
      [
        { opacity: 0, transform: "scale(.2) rotate(-8deg)" },
        { opacity: 1, transform: "scale(1.09) rotate(2deg)", offset: 0.55 },
        { opacity: 1, transform: "scale(.98) rotate(0deg)", offset: 0.8 },
        { opacity: 1, transform: "none" },
      ],
      { duration: 620, easing: "cubic-bezier(.2,.85,.3,1)" },
    );
    pack.focus({ preventScroll: true });
    return attachTilt(pack, pack, 9);
  }, [stage, flash]);

  useEffect(() => {
    if (!opened) return;
    // 飛ばしたときに途中の動きを残さない。
    for (const animation of wrapRef.current?.getAnimations?.() ?? [])
      animation.cancel();
    for (const animation of backdropRef.current?.getAnimations?.() ?? [])
      animation.finish();
    if (reduced || !ideaSlotRef.current || !ideaCardRef.current) return;
    return attachTilt(ideaSlotRef.current, ideaCardRef.current, 13);
  }, [opened, reduced]);

  const setCut = (value: number) => {
    cutRef.current = Math.min(1, Math.max(cutRef.current, value));
    packRef.current?.style.setProperty("--cut", String(cutRef.current));
  };

  const tear = async () => {
    const pack = packRef.current;
    const wrap = wrapRef.current;
    if (tornRef.current || !pack || !wrap || !stripRef.current) return;
    tornRef.current = true;
    setStage("tearing");
    // 残りを切り終える。
    const from = cutRef.current;
    if (typeof pack.animate === "function") {
      const started = performance.now();
      const duration = 380 * (1 - from);
      while (cutRef.current < 1 && aliveRef.current) {
        const ratio =
          duration > 0 ? (performance.now() - started) / duration : 1;
        setCut(from + (1 - from) * Math.min(1, ratio));
        await new Promise(requestAnimationFrame);
      }
    }
    setCut(1);
    navigator.vibrate?.(12);
    if (lightRef.current)
      void animate(
        lightRef.current,
        [
          { opacity: 0.9, transform: "scaleX(1)" },
          { opacity: 1, transform: "scaleX(1.15) scaleY(1.8)", offset: 0.4 },
          { opacity: 0, transform: "scaleX(1.2) scaleY(1.2)" },
        ],
        { duration: 1100, easing: "ease-out" },
      );
    await animate(
      stripRef.current,
      [
        { transform: "none", opacity: 1 },
        { transform: "translate(80px, -160px) rotate(26deg)", opacity: 0 },
      ],
      { duration: 520, easing: "cubic-bezier(.3,0,.6,1)" },
    );
    // ため。動きを持たない環境では待たない。
    if (typeof pack.animate === "function") await wait(160);
    if (openedRef.current || !aliveRef.current) return;
    const rise = Math.round(height * 0.74);
    wrap.style.opacity = "1";
    await animate(
      wrap,
      [
        { transform: "translateY(16px) scale(.9)" },
        { transform: `translateY(${-rise}px) scale(.9)` },
      ],
      { duration: 620, easing: "cubic-bezier(.25,.8,.3,1)" },
    );
    if (openedRef.current || !aliveRef.current) return;
    if (wrap.parentElement) wrap.parentElement.style.zIndex = "2";
    void animate(
      pack,
      [
        { transform: "none", opacity: 1 },
        { transform: "translateY(420px)", opacity: 0 },
      ],
      { duration: 520, easing: "cubic-bezier(.5,0,.9,.5)" },
    );
    flash(1, 1000);
    if (layerRef.current) burstSparks(layerRef.current, styles.spark ?? "", 34);
    await animate(
      wrap,
      [
        { transform: `translateY(${-rise}px) scale(.9) rotateY(0deg)` },
        {
          transform: "translateY(14px) scale(1.06) rotateY(-200deg)",
          offset: 0.55,
        },
        { transform: "translateY(0px) scale(1) rotateY(-360deg)" },
      ],
      { duration: 900, easing: "cubic-bezier(.2,.75,.25,1)" },
    );
    if (aliveRef.current) showCard("tear");
  };

  const progressAt = (event: React.PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
  };

  const showsPack = stage === "pack" || stage === "tearing";
  return (
    <DialogPrimitive.Content
      aria-describedby={undefined}
      className={styles.stage}
      style={
        {
          "--w": width,
          "--h": height,
          "--cy": `${layout.centerY}px`,
          "--actions-y": `${layout.actionsY}px`,
          "--paper": cards.idea.color,
        } as React.CSSProperties
      }
      data-testid="decided-card-show"
      data-stage={stage}
      data-shape={shape}
      tabIndex={-1}
      onEscapeKeyDown={(event) => {
        event.preventDefault();
        if (stage === "card") onDone();
        else showCard("skip");
      }}
      onInteractOutside={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      <DialogPrimitive.Title className="sr-only">
        {t("title")}
      </DialogPrimitive.Title>
      <div ref={backdropRef} className={styles.backdrop} />
      <div ref={flushRef} className={styles.flush} />
      <div className={styles.center}>
        {opened ? (
          <div
            ref={ideaSlotRef}
            className={styles.ideaSlot}
            data-shown={withIdea}
            style={
              {
                width: ideaSize.width * layout.both.scale,
                height: ideaSize.height * layout.both.scale,
                "--x": `${layout.both.idea.x}px`,
                "--y": `${layout.both.idea.y}px`,
              } as React.CSSProperties
            }
          >
            <div ref={ideaCardRef} className={styles.card}>
              <div className={styles.face}>
                <canvas
                  ref={ideaCanvasRef}
                  className={styles.canvas}
                  role="img"
                  aria-label={
                    withIdea ? t("card", { idea: source.idea }) : undefined
                  }
                  aria-hidden={!withIdea || undefined}
                />
                <div className={styles.foil} />
                <div className={styles.glare} />
              </div>
            </div>
          </div>
        ) : null}
        <div
          className={styles.certificateSlot}
          style={
            withIdea
              ? {
                  transform: `translate(${layout.both.certificate.x}px, ${layout.both.certificate.y}px) scale(${layout.both.scale / layout.scale})`,
                }
              : undefined
          }
        >
          <div
            ref={wrapRef}
            className={styles.cardWrap}
            style={{ opacity: opened ? 1 : 0 }}
          >
            <CertificateCard
              content={cards.certificate}
              scale={layout.scale}
              label={t("certificateCard")}
              active={opened}
            />
          </div>
        </div>
        {showsPack ? (
          <button
            ref={packRef}
            type="button"
            className={styles.pack}
            onPointerDown={(event) => {
              dragRef.current = event.pointerId;
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (dragRef.current !== event.pointerId || tornRef.current)
                return;
              setCut(progressAt(event));
              if (cutRef.current > TEAR_AT) void tear();
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            // なぞり始めて途中で離しても、押しただけでも開く。
            onClick={() => void tear()}
          >
            <span className={styles.packBody}>
              <span ref={lightRef} className={styles.light} />
              <span className={styles.front}>
                <span className={styles.logo}>Idea Boost</span>
                <span className={styles.chips}>
                  {source.notes.slice(0, CHIP_LIMIT).map((note) => (
                    <i key={note.id} style={{ backgroundColor: note.color }} />
                  ))}
                </span>
              </span>
              <span ref={stripRef} className={styles.strip} />
              <span className={styles.cutLine} />
              {stage === "pack" ? (
                <span className={styles.handle}>
                  <ChevronsRight aria-hidden="true" className="size-6" />
                </span>
              ) : null}
            </span>
            {/* 名前は中身から作り、音声操作で見えている「Idea Boost」を言えば押せるようにする。 */}
            <span className="sr-only">{t("open")}</span>
          </button>
        ) : null}
      </div>
      <div ref={layerRef} className={styles.layer} inert />
      {stage === "card" ? (
        <div className={styles.actions}>
          <DecidedCardShare
            image={image}
            withIdea={withIdea}
            onWithIdeaChange={setWithIdea}
            onNext={onDone}
          />
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className={styles.skip}
          onClick={() => showCard("skip")}
        >
          {t("skip")}
        </Button>
      )}
    </DialogPrimitive.Content>
  );
}
