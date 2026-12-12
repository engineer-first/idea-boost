import { Button } from "@/components/ui/button";
import { getRoomPhaseLabel } from "@/contracts/phase";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-creation";
import {
  VERIFICATION_CHECKPOINTS,
  type VerificationActive,
  type VerificationCheckpoint,
  type VerificationOutcomeScenario,
  type VerificationStatus,
} from "@/contracts/verification";
import { DEV_USERS } from "@/lib/session/dev-users";
import { OUTCOME_CASES, VERIFICATION_DESCRIPTIONS } from "./verification-copy";

export type VerificationViewProps = {
  active: VerificationActive | null;
  status: VerificationStatus | null;
  pending: boolean;
  error: string | null;
  isOwner: boolean;
  onCreate: (checkpoint: VerificationCheckpoint) => void;
  onVote: () => void;
  onRetry: () => void;
  roomName: string;
  onRoomNameChange: (name: string) => void;
  onOutcome: (scenario: VerificationOutcomeScenario) => void;
  onRecover: () => void;
};
export function VerificationView({
  active,
  status,
  pending,
  error,
  isOwner,
  onCreate,
  onVote,
  onRetry,
  roomName,
  onRoomNameChange,
  onOutcome,
  onRecover,
}: VerificationViewProps) {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-muted/20">
      <div className="mx-auto max-w-5xl space-y-7 px-6 py-8">
        <header className="space-y-2">
          <p className="text-base font-medium text-muted-foreground">
            Idea Boost / 開発用
          </p>
          <h1 className="text-3xl font-bold">検証する状態を選ぶ</h1>
          <p className="text-muted-foreground">
            ステップを押すと、付箋付きの新しいルームを準備します。追従中のボードは、別ブラウザも含めて切り替わります。
          </p>
        </header>
        <section
          aria-label="現在の検証"
          className="space-y-3 rounded-lg border bg-background p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="font-semibold">
              {pending
                ? "検証状態を準備中…"
                : active
                  ? `検証中：${status ? getRoomPhaseLabel(status.phase) : active.checkpoint}`
                  : "まだ検証ルームがありません。ステップを選んでください。"}
            </p>
            <Button asChild>
              <a
                href="/dev/verify/board"
                target="idea-boost-verification"
                rel="opener"
              >
                検証ボードを開く
              </a>
            </Button>
          </div>
          <p className="text-base text-muted-foreground">
            ボードに検証用の操作UIは表示しません。作り直す前のルームは残ります。
          </p>
          {active && (
            <div className="flex flex-wrap gap-4 text-base">
              <a
                className="underline"
                href={`/rooms/${active.roomId}`}
                target="_blank"
                rel="noreferrer"
              >
                このルームを固定して開く（追従なし）
              </a>
              <span>招待コード：{active.inviteCode}</span>
            </div>
          )}
          {isOwner && status?.canCompleteVotes && (
            <div className="flex items-center gap-3">
              <Button variant="secondary" disabled={pending} onClick={onVote}>
                他2人の投票を完了する
              </Button>
              <span className="text-base text-muted-foreground">
                他参加者 {status.completedOtherVoters}/2人完了
              </span>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 text-base text-destructive"
            >
              {error}
              <Button variant="secondary" disabled={pending} onClick={onRetry}>
                再取得
              </Button>
            </div>
          )}
        </section>
        {isOwner && (
          <section
            aria-label="共有成果の検証"
            className="space-y-4 rounded-lg border bg-background p-5"
          >
            <h2 className="text-lg font-semibold">共有成果の保存と閲覧</h2>
            <p className="text-base text-muted-foreground">
              各ケースは新しいルームを作ります。非共有メモは成果に含まれません。完了後にボードを編集しても確定した記録は変わりません。
            </p>
            <label className="block space-y-2 text-base">
              <span>成果検証のルーム名（任意）</span>
              <input
                className="block w-full rounded-md border bg-background px-3 py-2"
                value={roomName}
                maxLength={ROOM_CREATION_NAME_MAX}
                disabled={pending}
                onChange={(event) => onRoomNameChange(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {OUTCOME_CASES.map((item) => (
                <Button
                  key={item.scenario}
                  variant="secondary"
                  disabled={pending}
                  onClick={() => onOutcome(item.scenario)}
                >
                  {item.label}を準備
                </Button>
              ))}
              <Button
                variant="secondary"
                disabled={pending || !active}
                onClick={onRecover}
              >
                現在のルームの保存障害を解除
              </Button>
            </div>
            <p className="text-base text-muted-foreground">
              障害を解除するとサーバーの再試行が再開します。期限切れは実際の180日判定を通り、一覧から消えます。
            </p>
            <Button asChild>
              <a href="/shared-outcomes" target="_blank" rel="noreferrer">
                成果一覧を開く
              </a>
            </Button>
          </section>
        )}
        {isOwner ? (
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((phase) => (
              <section key={phase} className="space-y-3">
                <h2 className="font-semibold">
                  {phase === 1
                    ? "1 課題整理"
                    : phase === 2
                      ? "2 問い"
                      : "3 アイデア"}
                </h2>
                {VERIFICATION_CHECKPOINTS.filter(
                  (item) =>
                    item.phase.kind === "step" && item.phase.phase === phase,
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={pending}
                    onClick={() => onCreate(item.id)}
                    className="w-full cursor-pointer rounded-lg border bg-background p-4 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-50"
                  >
                    <span className="block text-base font-semibold">
                      {item.label}
                    </span>
                    <span className="mt-2 block text-xs leading-relaxed text-muted-foreground">
                      {VERIFICATION_DESCRIPTIONS[item.id]}
                    </span>
                  </button>
                ))}
              </section>
            ))}
          </div>
        ) : (
          <p>
            状態の切り替えはOwnerで操作してください。このアカウントでは検証ボードを開けます。
          </p>
        )}
        {isOwner && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onCreate("lobby")}
          >
            開始待ちを準備する
          </Button>
        )}
        <section className="space-y-2 border-t pt-5 text-base text-muted-foreground">
          <h2 className="font-medium text-foreground">
            別ブラウザでも同じ検証に参加
          </h2>
          <p>
            下のアカウントでログインし、各ブラウザで /dev/verify/board
            を開いてください。Ownerを複数タブで開くこともできます。Viewerも通常の参加者です。
          </p>
          <p>
            {DEV_USERS.map((user) => user.email).join(" / ")}
            （共通パスワード：password）
          </p>
          <p>
            グループ数、採用・取消、タイマーなどの細かな状態は、ボードの通常操作で調整できます。
          </p>
        </section>
      </div>
    </main>
  );
}
