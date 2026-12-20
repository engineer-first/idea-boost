"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { encode } from "uqr";
import { cn } from "@/lib/utils";

// 展示のデモで、来た人がスマホで読み取って入る QR。読み取れるよう、色は白地に黒で固定する。
export function DemoInviteQr({
  inviteUrl,
  className,
}: {
  inviteUrl: string;
  className?: string;
}) {
  const t = useTranslations("app.demoRoom");
  const { size, path } = useMemo(() => {
    const { data, size } = encode(inviteUrl, { border: 2 });
    return {
      size,
      path: data
        .flatMap((row, y) =>
          row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
        )
        .join(""),
    };
  }, [inviteUrl]);
  return (
    <figure className={cn("flex flex-col items-center gap-1.5", className)}>
      <svg
        role="img"
        aria-label={t("qrLabel")}
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        className="aspect-square w-full rounded-lg"
      >
        <path fill="white" d={`M0 0h${size}v${size}H0z`} />
        <path fill="black" d={path} />
      </svg>
      <figcaption className="text-sm font-bold">{t("qrCaption")}</figcaption>
    </figure>
  );
}
