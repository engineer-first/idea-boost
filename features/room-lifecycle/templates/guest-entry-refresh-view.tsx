import { Button } from "@/components/ui/button";
import {
  GUEST_IDENTITY_HOME_LABEL,
  GUEST_IDENTITY_UNAVAILABLE_MESSAGE,
  GUEST_IDENTITY_UNAVAILABLE_TITLE,
} from "../logic/guest-identity-message";

export type GuestEntryRefreshViewProps = {
  state: "checking" | "retry" | "identity_unavailable";
  onRetry: () => void;
};

export function GuestEntryRefreshView({
  state,
  onRetry,
}: GuestEntryRefreshViewProps) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/80 p-4">
      {state === "identity_unavailable" ? (
        <section className="relative mx-auto my-8 w-full max-w-lg space-y-6 rounded-lg border bg-background p-6">
          <h1 className="text-xl font-semibold leading-snug text-balance">
            {GUEST_IDENTITY_UNAVAILABLE_TITLE}
          </h1>
          <p className="text-base leading-relaxed">
            {GUEST_IDENTITY_UNAVAILABLE_MESSAGE}
          </p>
          <Button asChild className="min-h-11">
            <a href="/home">{GUEST_IDENTITY_HOME_LABEL}</a>
          </Button>
        </section>
      ) : (
        <section className="relative mx-auto my-8 w-full max-w-md space-y-4 rounded-lg border bg-background p-6">
          <p role="status" className="leading-relaxed">
            {state === "checking"
              ? "ルームを確認しています…"
              : "通信を確認して、もう一度お試しください。"}
          </p>
          {state === "retry" && (
            <Button className="min-h-11" onClick={onRetry}>
              もう一度試す
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
