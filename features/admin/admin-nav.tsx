"use client";

import Link from "next/link";
import { type ReactElement, useEffect, useRef } from "react";

export type AdminSection =
  | "overview"
  | "outcomes"
  | "feedback"
  | "access"
  | "audit"
  | "deletions";

const ITEMS: Array<{ key: AdminSection; href: string; label: string }> = [
  { key: "overview", href: "/admin", label: "概要" },
  { key: "outcomes", href: "/shared-outcomes", label: "共有成果" },
  { key: "feedback", href: "/feedback", label: "意見" },
  { key: "access", href: "/admin/access", label: "閲覧できる人" },
  { key: "audit", href: "/admin/audit", label: "閲覧の記録" },
  { key: "deletions", href: "/admin/deletions", label: "削除の記録" },
];

// 管理用の画面どうしを行き来するための帯。権限の判定は各画面と API が行う。
// outcomes=false は運営が成果を読まない設定の環境で、共有成果への入口を出さない。
export function AdminNav({
  current,
  outcomes = true,
}: {
  current: AdminSection;
  outcomes?: boolean;
}): ReactElement {
  const listRef = useRef<HTMLUListElement>(null);
  // スマホ縦ではタブ列が横にはみ出すため、今のタブが列の外にあれば見える所まで横に送る。
  // ページ自体は縦に動かさないよう scrollIntoView ではなく列の scrollLeft だけを変える。
  useEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>(
      `a[data-section="${current}"]`,
    );
    if (!list || !link) return;
    const reveal = () => {
      const area = list.getBoundingClientRect();
      const tab = link.getBoundingClientRect();
      if (tab.left < area.left) list.scrollLeft -= area.left - tab.left;
      else if (tab.right > area.right)
        list.scrollLeft += tab.right - area.right;
    };
    reveal();
    // Web フォントの読込や画面の回転でタブの幅が変わると、また列の外へ出るので送り直す。
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    observer?.observe(list);
    observer?.observe(link);
    return () => observer?.disconnect();
  }, [current]);
  return (
    <nav
      aria-label="管理メニュー"
      className="shrink-0 border-b bg-background px-4 sm:px-8"
    >
      <ul
        ref={listRef}
        className="mx-auto flex max-w-6xl gap-1 overflow-x-auto"
      >
        {ITEMS.filter((item) => outcomes || item.key !== "outcomes").map(
          (item) => (
            <li key={item.key} className="shrink-0">
              <Link
                href={item.href}
                data-section={item.key}
                aria-current={item.key === current ? "page" : undefined}
                className="inline-flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground"
              >
                {item.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}
