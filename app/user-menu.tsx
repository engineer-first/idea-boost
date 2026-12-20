"use client";

import { ChevronDown, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AccountDeletionMenuItem,
  type AccountDeletionResult,
  DisplayNameDialog,
  SignOutControl,
  useDisplayName,
} from "@/features/auth";
import { LOGGED_IN_LANDING_PATHS } from "@/lib/landing-path";

export type UserMenuProps = {
  userName: string;
  signOutAction: () => Promise<void>;
  deleteAccountAction?: (
    expectedPrincipal: string,
  ) => Promise<AccountDeletionResult>;
  isHome: boolean;
  sessionKind?: "guest" | "account";
  currentUserId?: string;
};

export function UserMenu({
  userName,
  isHome,
  currentUserId,
  sessionKind,
  signOutAction,
  deleteAccountAction,
}: UserMenuProps) {
  const locale = useLocale();
  const t = useTranslations("app.menu");
  const displayName = useDisplayName({ currentUserId });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={menuTrigger}
            variant="ghost"
            aria-label={
              userName ? t("ariaWithName", { name: userName }) : t("aria")
            }
            // Button の既定は縮まない。狭い幅では名前の側を省略し、メニューの印を画面に残す。
            className="min-h-11 min-w-11 max-w-48 shrink gap-1.5 px-2 sm:max-w-60"
          >
            {userName ? (
              <span
                className="truncate text-xs text-muted-foreground"
                data-testid="app-header-user-name"
              >
                {userName}
              </span>
            ) : (
              <UserRound className="size-4" aria-hidden />
            )}
            <ChevronDown
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-80 max-w-[calc(100vw-2rem)] p-1"
        >
          {isHome && (
            <>
              <Button
                variant="ghost"
                className="min-h-11 w-full justify-start gap-3 px-2"
                onClick={() => {
                  setMenuOpen(false);
                  void displayName.request();
                }}
              >
                {t("editDisplayName")}
              </Button>
              <Button
                asChild
                variant="ghost"
                className="min-h-11 w-full justify-start gap-3 px-2"
              >
                {/* 運営者のページは LP のフッターから開く。 */}
                <Link
                  href={LOGGED_IN_LANDING_PATHS[locale === "en" ? "en" : "ja"]}
                  onClick={() => setMenuOpen(false)}
                >
                  {t("about")}
                </Link>
              </Button>
              <hr className="my-1 border-t border-border" />
            </>
          )}
          <SignOutControl
            sessionKind={sessionKind}
            signOutAction={signOutAction}
            onConfirmationClosed={() => {
              requestAnimationFrame(() => menuTrigger.current?.focus());
            }}
            variant="ghost"
            size="default"
            className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-2 text-left"
            icon={<LogOut className="size-4" aria-hidden="true" />}
          />
          {currentUserId && deleteAccountAction && (
            <AccountDeletionMenuItem
              principal={currentUserId}
              deleteAction={deleteAccountAction}
              onConfirmationClosed={() => {
                requestAnimationFrame(() => menuTrigger.current?.focus());
              }}
              className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-2 text-left"
            />
          )}
        </PopoverContent>
      </Popover>
      <DisplayNameDialog
        controls={displayName}
        onClosed={() => menuTrigger.current?.focus()}
      />
    </>
  );
}
