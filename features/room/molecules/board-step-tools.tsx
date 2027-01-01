import { AUTO_GROUP_ENTRANCE_MS } from "../logic/use-auto-group-entrance";
import {
  AutoGroupButton,
  type AutoGroupButtonProps,
} from "./auto-group-button";
import autoGroupEntranceStyles from "./auto-group-entrance.module.css";
import {
  DemoNotesButton,
  type DemoNotesButtonProps,
} from "./demo-notes-button";

export type BoardStepToolsProps = {
  phaseKey: string;
  /** このステップで「AI でグループ分け」を出すときだけ渡す。 */
  autoGrouping: AutoGroupButtonProps | undefined;
  autoGroupEntrance: { ready: boolean; entering: boolean };
  demoNotes: DemoNotesButtonProps | undefined;
  /** つながっていない・タイマーが止まっている間は押せない。 */
  disabled: boolean;
};

/** ステップの下中央に置く道具（デモの付箋・AI でグループ分け）を、1 つの枠にまとめる。 */
export function BoardStepTools({
  phaseKey,
  autoGrouping,
  autoGroupEntrance,
  demoNotes,
  disabled,
}: BoardStepToolsProps) {
  return (
    // 上部の操作欄・決定ステップの操作欄と同じ高さ・角丸・影にそろえる。
    // スマホ縦では横に収まらないので、枠の幅を保ったまま縦に積む。
    <div
      // ボタンが 1 つだけのスマホ縦では、付箋を広く見せるため、白い枠を外してボタンだけを浮かせる。
      className={`pointer-events-auto flex min-h-14 max-w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background p-1.5 shadow-tool max-[639px]:flex-col max-[639px]:items-stretch ${demoNotes === undefined ? "max-[639px]:min-h-0 max-[639px]:rounded-lg max-[639px]:border-0 max-[639px]:p-0" : ""} ${autoGroupEntrance.entering ? autoGroupEntranceStyles.entrance : ""}`}
      data-entering={autoGroupEntrance.entering || undefined}
    >
      {demoNotes ? (
        <DemoNotesButton
          {...demoNotes}
          disabled={demoNotes.disabled || disabled}
        />
      ) : null}
      {autoGrouping ? (
        // ステップが変わったら付け直し、「AI の学習に使われません」の吹き出しをまた出す。
        <AutoGroupButton
          key={phaseKey}
          {...autoGrouping}
          connected={autoGrouping.connected && !disabled}
          introReady={autoGroupEntrance.ready}
          introDelayMs={autoGroupEntrance.entering ? AUTO_GROUP_ENTRANCE_MS : 0}
        />
      ) : null}
    </div>
  );
}
