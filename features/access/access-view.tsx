import { type JSX, useEffect, useId, useRef } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  type AccessUserSchema,
  type ManagedReadPermission,
  PERMISSIONS,
} from "@/contracts/access";

type AccessUser = z.infer<typeof AccessUserSchema>;
// 反映中は入力欄とボタンを disabled にするため、ブラウザはフォーカスを body へ外す。
// 反映が終わったら、操作した権限の欄の中へフォーカスを戻すための記録。
type FocusReturn =
  | { kind: "add" | "retry"; started: boolean }
  | { kind: "remove"; email: string; index: number; started: boolean };
export type AccessViewProps = {
  permission?: ManagedReadPermission;
  users: AccessUser[];
  email: string;
  loading: boolean;
  pending: boolean;
  error: string | null;
  onEmailChange(value: string): void;
  onAdd(): void;
  onRemove(email: string): void;
  // 送り直しても結果の変わらない失敗では渡さず、再試行を出さない。
  onRetry?(): void;
};
export function AccessView({
  permission = PERMISSIONS.readSharedOutcomes,
  users,
  email,
  loading,
  pending,
  error,
  onEmailChange,
  onAdd,
  onRemove,
  onRetry,
}: AccessViewProps): JSX.Element {
  const helpId = useId();
  const headingId = useId();
  const feedback = permission === PERMISSIONS.readFeedback;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const focusReturn = useRef<FocusReturn | null>(null);
  useEffect(() => {
    const target = focusReturn.current;
    if (!target) return;
    if (pending || loading) {
      target.started = true;
      return;
    }
    if (!target.started) return;
    focusReturn.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (target.kind === "retry" && retryRef.current) {
      retryRef.current.focus();
      return;
    }
    if (target.kind === "remove" && users.length > 0) {
      const kept = users.findIndex((user) => user.email === target.email);
      const next =
        users[kept >= 0 ? kept : Math.min(target.index, users.length - 1)];
      const button = Array.from(
        listRef.current?.querySelectorAll<HTMLButtonElement>(
          "button[data-email]",
        ) ?? [],
      ).find((element) => element.dataset.email === next?.email);
      if (button) {
        button.focus();
        return;
      }
    }
    inputRef.current?.focus();
  }, [pending, loading, users]);
  return (
    <section aria-labelledby={headingId} className="py-4 sm:py-6">
      <div className="mx-auto max-w-6xl space-y-8 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-2">
          <h2 id={headingId} className="text-2xl font-semibold">
            {feedback ? "意見閲覧権限" : "成果閲覧権限"}
          </h2>
          <p className="text-base text-muted-foreground">
            {feedback
              ? "意見の閲覧権限を追加・取消します。共有成果の閲覧権限や管理権限は変更されません。"
              : "共有成果の閲覧権限を追加・取消します。意見の閲覧権限や管理権限は変更されません。"}
          </p>
        </header>
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 break-all text-base text-destructive"
          >
            {error}
            {onRetry ? (
              <Button
                variant="secondary"
                className="min-h-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                ref={retryRef}
                disabled={loading || pending}
                onClick={() => {
                  focusReturn.current = { kind: "retry", started: false };
                  onRetry();
                }}
              >
                再試行
              </Button>
            ) : null}
          </div>
        )}
        <section
          className="max-w-2xl space-y-3"
          aria-busy={loading || pending}
          aria-live="polite"
        >
          <h3 className="font-semibold">
            {feedback ? "意見を閲覧できるユーザー" : "成果を閲覧できるユーザー"}
          </h3>
          {pending && (
            <p role="status" className="text-base text-muted-foreground">
              閲覧権限を反映中…
            </p>
          )}
          {loading ? (
            <p role="status">読み込み中…</p>
          ) : users.length === 0 ? (
            !error && (
              <p className="text-base text-muted-foreground">
                閲覧者はいません。
              </p>
            )
          ) : (
            <ul ref={listRef} className="divide-y">
              {users.map((user, index) => (
                <li
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="break-all font-medium">
                      {user.name || "名前未設定"}
                    </p>
                    <p className="break-all text-base text-muted-foreground">
                      {user.email}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    disabled={pending || loading}
                    aria-label={`${user.email} の閲覧権限を取り消す`}
                    data-email={user.email}
                    onClick={() => {
                      focusReturn.current = {
                        kind: "remove",
                        email: user.email,
                        index,
                        started: false,
                      };
                      onRemove(user.email);
                    }}
                  >
                    権限を取り消す
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <form
          className="max-w-2xl space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            focusReturn.current = { kind: "add", started: false };
            onAdd();
          }}
        >
          <h3 className="font-semibold">閲覧者を追加</h3>
          <p id={helpId} className="text-base text-muted-foreground">
            Idea Boost に Google
            ログイン済みのメールアドレスを入力してください。
          </p>
          <label className="block space-y-1 text-base">
            <span>メールアドレス</span>
            <input
              ref={inputRef}
              type="email"
              required
              disabled={pending || loading}
              aria-describedby={helpId}
              autoComplete="email"
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              className="block min-h-11 w-full rounded-md border bg-background px-3 text-base placeholder:text-muted-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              placeholder="email@example.com"
            />
          </label>
          <Button
            className="min-h-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            type="submit"
            disabled={pending || loading || !email.trim()}
          >
            追加
          </Button>
        </form>
      </div>
    </section>
  );
}

export function AccessDeniedView({
  permission = PERMISSIONS.readSharedOutcomes,
  unauthenticated,
  error,
  loading,
  onRetry,
}: {
  permission?: ManagedReadPermission;
  unauthenticated: boolean;
  error: string | null;
  loading: boolean;
  onRetry(): void;
}): JSX.Element {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="py-4 sm:py-6">
      <div className="mx-auto max-w-6xl space-y-4 rounded-lg border bg-card p-6 sm:p-10">
        <h2 id={headingId} className="text-2xl font-semibold">
          {permission === PERMISSIONS.readFeedback
            ? "意見閲覧権限"
            : "成果閲覧権限"}
        </h2>
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
        {loading && <p role="status">管理権限を確認中…</p>}
        <div className="flex flex-wrap items-center gap-4">
          {unauthenticated && (
            <a
              className="text-base underline underline-offset-4"
              href="/login?next=%2Fadmin%2Faccess"
            >
              ログインする
            </a>
          )}
          <Button
            className="min-h-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            variant="secondary"
            disabled={loading}
            onClick={onRetry}
          >
            再試行
          </Button>
        </div>
      </div>
    </section>
  );
}
