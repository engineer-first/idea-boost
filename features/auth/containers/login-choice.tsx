"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { GuestNameForm } from "../molecules/guest-name-form";
import { LoginCard, type LoginCardProps } from "../molecules/login-card";

export type LoginChoiceProps = Omit<LoginCardProps, "guestForm"> & {
  next: string;
};

// ログインで減る理由を分けるため、どの入り方を押したか・ゲストで入れたか・失敗して戻ったかを数える。
// 送るのは入り方の種類名だけで、名前やメールアドレスは送らない。
// Google で入れたかは、押した後に /login 以外の画面を見たかで数える（docs/operations/analytics.md）。
export function LoginChoice({ next, ...props }: LoginChoiceProps) {
  const router = useRouter();
  const [guestPending, setGuestPending] = useState(false);
  const failed = Boolean(props.error);
  useEffect(() => {
    if (failed) void captureAnalyticsEvent("login_failed", {});
  }, [failed]);
  return (
    <LoginCard
      {...props}
      guestPending={guestPending}
      onMethodChoose={(method) =>
        void captureAnalyticsEvent("login_method_chosen", { method })
      }
      guestForm={
        <GuestNameForm
          onPrepared={() => {
            void captureAnalyticsEvent("login_completed", { method: "guest" });
            router.replace(next);
          }}
          onPendingChange={setGuestPending}
        />
      }
    />
  );
}
