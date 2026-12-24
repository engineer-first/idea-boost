"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { RoomRecipeId } from "@/contracts/room-start-choice";
import { saveHomeReturnState } from "@/lib/room-client/home-return-state";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { landingCtaClass } from "../logic/landing-styles";

/** 見出しの「約30分」に合う流れ（時間の合計が 30 分）。ホームの既定は長い流れなので、選んでから渡す。 */
const VIDEO_RECIPE: RoomRecipeId = "quick";

/** 同じタブのホームに、選んだ流れを控えで渡す。ログインを挟んでも残る。ホームでいつでも選び直せる。 */
export function VideoStartLink({ href, cta }: { href: string; cta: string }) {
  return (
    <Link
      href={href}
      prefetch={landingLinkPrefetch(href)}
      className={`${landingCtaClass} gap-2 text-lg`}
      data-analytics-cta={cta}
      onClick={() => saveHomeReturnState({ choice: VIDEO_RECIPE })}
    >
      今すぐ試す
      <ArrowRight aria-hidden="true" className="size-5" />
    </Link>
  );
}
