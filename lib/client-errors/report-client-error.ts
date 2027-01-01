import { isAnalyticsHost } from "@/lib/analytics/analytics-config";
import { createClientErrorReporter } from "./client-error-report";

const report = createClientErrorReporter(
  (body) => {
    navigator.sendBeacon(
      "/api/client-errors",
      new Blob([JSON.stringify(body)], { type: "application/json" }),
    );
  },
  () => window.location,
);

/** 本番のビルドの、利用者の画面だけから知らせる（手元の開発と管理の画面は送らない）。 */
export const reportClientError: typeof report = (kind, error) => {
  if (process.env.NODE_ENV !== "production") return;
  if (!isAnalyticsHost(window.location.hostname)) return;
  report(kind, error);
};

/** どこでも捕まえられなかった例外と Promise を知らせる。 */
export function listenClientErrors(target: Window): void {
  target.addEventListener("error", (event) =>
    reportClientError("error", event.error),
  );
  target.addEventListener("unhandledrejection", (event) =>
    reportClientError("rejection", event.reason),
  );
}
