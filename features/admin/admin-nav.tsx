import Link from "next/link";
import type { ReactElement } from "react";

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
  return (
    <nav
      aria-label="管理メニュー"
      className="shrink-0 border-b bg-background px-4 sm:px-8"
    >
      <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto">
        {ITEMS.filter((item) => outcomes || item.key !== "outcomes").map(
          (item) => (
            <li key={item.key} className="shrink-0">
              <Link
                href={item.href}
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
