"use client";

import { ArrowLeft, KeyRound, ShieldAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DevAuthState } from "../logic/actions";
import {
  DEV_AUTH_DEFAULT_EMAIL,
  DEV_AUTH_DEFAULT_PASSWORD,
} from "../logic/dev-auth-defaults";

export type LoginCardProps = {
  guestForm: ReactNode;
  guestPending?: boolean;
  // 許可ドメインがある専用環境ではゲストを禁止し、Google だけを出す。
  allowGuest?: boolean;
  error?: string;
  aboutHref?: string;
  // 招待URLから来た人に、ログインの先でルームへ参加することを示す。
  invited?: boolean;
  isConfigured: boolean;
  showDevAuth: boolean;
  googleAction: (formData: FormData) => void | Promise<void>;
  /** 入り方（Google・ゲスト）を押したとき。計測に使う。 */
  onMethodChoose?: (method: "google" | "guest") => void;
  passwordAction: (
    previousState: DevAuthState,
    formData: FormData,
  ) => Promise<DevAuthState>;
};

const startButtonClassName = "h-14 w-full gap-2 rounded-full font-semibold";
// 選ぶ・名前を入れるが入れ替わったとき、下から短く現れる。
const stepClassName =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200";

export function LoginCard({
  guestForm,
  guestPending = false,
  allowGuest = true,
  error,
  aboutHref = "/about",
  invited = false,
  isConfigured,
  showDevAuth,
  googleAction,
  passwordAction,
  onMethodChoose,
}: LoginCardProps) {
  const t = useTranslations("app.login");
  const [step, setStep] = useState<"choice" | "guest">("choice");
  const previousStep = useRef(step);
  const guestHeadingId = useId();
  const guestHeadingRef = useRef<HTMLHeadingElement>(null);
  const guestSectionRef = useRef<HTMLElement>(null);
  const guestButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (step === "guest") {
      // ゲスト段階でやることは名前の入力だけなので、入力欄へ直接フォーカスする。
      const input = guestSectionRef.current?.querySelector("input");
      if (input) input.focus();
      else guestHeadingRef.current?.focus();
    } else {
      guestButtonRef.current?.focus();
    }
  }, [step]);

  const [state, devAction, pending] = useActionState(passwordAction, {});
  const [email, setEmail] = useState(DEV_AUTH_DEFAULT_EMAIL);
  const [password, setPassword] = useState(DEV_AUTH_DEFAULT_PASSWORD);
  const loginError = state.error ?? error;

  return (
    <main className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-board-ground px-6 pb-6 text-foreground">
      {/* 中身の高さが変わってもロゴが動かないよう、上からの位置を画面の高さだけで決める。 */}
      <div className="mx-auto mt-[max(24px,calc(50svh-250px))] w-full max-w-100 shrink-0 space-y-5">
        <div className="text-center space-y-2">
          <h1 className="text-[44px] leading-tight font-black tracking-tight text-primary">
            Idea Boost
          </h1>
          <p className="text-balance text-base text-muted-foreground">
            <span className="inline-block">{t("sloganFirst")}</span>
            <span className="inline-block">{t("sloganSecond")}</span>
          </p>
        </div>

        {invited && (
          <p className="text-center text-xl leading-relaxed font-bold text-balance [word-break:auto-phrase]">
            {t("invitedNotice")}
          </p>
        )}

        {loginError && (
          <div
            role="alert"
            className="p-3 text-base bg-danger-soft text-danger-text rounded-lg"
          >
            <span className="font-bold">{t("errorPrefix")}: </span>
            {loginError}
            <p className="mt-1">{t("retry")}</p>
          </div>
        )}

        {!isConfigured && (
          <div className="p-3 text-xs bg-warning-soft text-warning rounded-lg border border-warning/20 flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{t("authSetup")}</span>
          </div>
        )}

        {step === "choice" ? (
          <div className={cn("space-y-3", stepClassName)}>
            <form
              action={googleAction}
              onSubmit={() => onMethodChoose?.("google")}
            >
              <Button
                type="submit"
                variant="outline"
                disabled={!isConfigured}
                className={cn(startButtonClassName, "border-line-strong")}
              >
                <svg
                  className="size-5 text-primary"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.535 0-6.4-2.865-6.4-6.4s2.865-6.4 6.4-6.4c1.554 0 2.973.55 4.077 1.458L20.89 4.09C18.57 1.92 15.43 1 12 1 5.925 1 1 5.925 1 12s4.925 11 11 11c6.28 0 11-4.42 11-11 0-.74-.08-1.285-.2-1.715H12.24z" />
                </svg>
                {t("google")}
              </Button>
            </form>
            {allowGuest && (
              <>
                <p className="text-center text-sm text-muted-foreground">
                  {t("divider")}
                </p>
                <Button
                  type="button"
                  disabled={!isConfigured}
                  className={cn(startButtonClassName, "text-lg")}
                  ref={guestButtonRef}
                  onClick={() => {
                    onMethodChoose?.("guest");
                    setStep("guest");
                  }}
                >
                  <UserRound aria-hidden="true" className="size-5" />
                  {t("guest")}
                </Button>
              </>
            )}
          </div>
        ) : (
          <section
            ref={guestSectionRef}
            className={cn("space-y-4", stepClassName)}
            aria-labelledby={guestHeadingId}
          >
            <h2
              id={guestHeadingId}
              ref={guestHeadingRef}
              tabIndex={-1}
              className="text-2xl font-bold focus:outline-none"
            >
              {t("guestHeading")}
            </h2>
            {guestForm}
            <button
              type="button"
              disabled={guestPending}
              onClick={() => setStep("choice")}
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-base text-muted-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              {t("back")}
            </button>
          </section>
        )}

        <Link
          href={aboutHref}
          className="flex min-h-11 items-center justify-center text-base text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          {t("about")}
        </Link>

        {showDevAuth && (
          <div className="space-y-4 pt-4 border-t border-border">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground justify-center">
              <KeyRound className="h-4 w-4" />
              <span>{t("devHeading")}</span>
            </div>
            <form action={devAction} className="space-y-3">
              <label
                htmlFor="dev-auth-email"
                className="block text-base font-medium"
              >
                {t("email")}
              </label>
              <input
                id="dev-auth-email"
                name="email"
                type="email"
                placeholder={t("email")}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                className="w-full px-3 py-2 border border-border rounded-md text-base focus:outline-primary bg-muted/50"
              />
              <label
                htmlFor="dev-auth-password"
                className="block text-base font-medium"
              >
                {t("password")}
              </label>
              <input
                id="dev-auth-password"
                name="password"
                type="password"
                placeholder="パスワード"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="w-full px-3 py-2 border border-border rounded-md text-base focus:outline-primary bg-muted/50"
              />
              <button
                type="submit"
                disabled={!isConfigured || pending}
                className="w-full py-2.5 bg-primary hover:bg-primary-strong text-primary-foreground rounded-lg text-base font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {pending ? t("pending") : t("devSubmit")}
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
