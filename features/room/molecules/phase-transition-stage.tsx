"use client";

import { useTranslations } from "next-intl";
import {
  Component,
  type CSSProperties,
  createRef,
  type ReactNode,
} from "react";
import { PHASE_MARKERS, PHASE_NUMBERS } from "../logic/phase-labels";
import type { ActivePhaseTransition } from "../logic/use-phase-transition";
import styles from "./phase-transition-overlay.module.css";

export type PhaseTransitionStageProps = {
  /** 今の動き。null・「視差効果を減らす」設定のときは盤面をそのまま置く。 */
  transition: ActivePhaseTransition | null;
  /** 本物の盤面（RoomBoardCanvas）。動きの間も作り直さず、同じ要素のまま動かす。 */
  children: ReactNode;
};

type PhaseTransitionStageState = {
  /** 移る元の盤面の写し。動きの鍵ごとに作る。 */
  copy: { key: number; board: HTMLElement } | null;
};

// フェーズの変わり目（課題 → 問い、問い → アイデア）で、本物の盤面を一枚の大きなホワイトボードの上で動かす舞台。
// 横に並ぶ①課題・②問い・③アイデアの盤面のうち、移る先の枠には本物の盤面（新しいフェーズの内容）を
// そのまま縮めて置き、移る元の枠には切り替わる直前の本物の盤面の写しを置く。カメラの動き（引く・横に移る・寄る）は
// PhaseTransitionOverlay と同じ keyframes で揃え、寄りきったときに本物の盤面が等倍・元の位置に戻るので、
// 動きの終わりに盤面が切り替わらない。
// 写しは DOM の複製で、React の外の静止画として扱う（操作・読み上げ・データの更新を持たない）。
// 切り替わる直前の DOM は、更新を反映する前に呼ばれる getSnapshotBeforeUpdate でしか取れないので class にする。
export class PhaseTransitionStage extends Component<
  PhaseTransitionStageProps,
  PhaseTransitionStageState
> {
  state: PhaseTransitionStageState = { copy: null };
  private readonly boardRef = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(
    previous: PhaseTransitionStageProps,
  ): HTMLElement | null {
    const next = this.props.transition;
    if (!next || next.reduced || next.key === previous.transition?.key)
      return null;
    const board = this.boardRef.current;
    return board ? copyBoard(board) : null;
  }

  componentDidUpdate(
    _previous: PhaseTransitionStageProps,
    _previousState: PhaseTransitionStageState,
    copy: HTMLElement | null,
  ) {
    const transition = this.props.transition;
    // 写しは同じ描画の続き（ブラウザが描く前）に置くので、移る元の枠が空のまま見えることはない。
    if (copy && transition)
      this.setState({ copy: { key: transition.key, board: copy } });
    else if (
      this.state.copy &&
      (!transition ||
        transition.reduced ||
        transition.key !== this.state.copy.key)
    )
      this.setState({ copy: null });
  }

  render() {
    const { transition, children } = this.props;
    const copy = this.state.copy;
    const active =
      transition && !transition.reduced && copy?.key === transition.key
        ? transition
        : null;
    return (
      <div
        className={styles.stage}
        data-phase-transition-stage={active ? "active" : "idle"}
        data-from={active?.from}
        data-to={active?.to}
        style={
          active
            ? ({
                "--from": active.from - 1,
                "--to": active.to - 1,
              } as CSSProperties)
            : undefined
        }
      >
        <div
          className={
            active
              ? `${styles.boardLayer} ${styles.boardZoom}`
              : styles.boardLayer
          }
        >
          <div
            ref={this.boardRef}
            className={
              active
                ? `${styles.boardLayer} ${styles.boardPan}`
                : styles.boardLayer
            }
            data-phase-transition-layer={active ? "active" : "idle"}
          >
            {children}
          </div>
        </div>
        {active && copy ? (
          <PhaseTransitionWorld
            key={active.key}
            from={active.from}
            to={active.to}
            copy={copy.board}
          />
        ) : null}
      </div>
    );
  }
}

// 盤面の後ろに広がるホワイトボード。三つの盤面の枠と名前・矢印を並べ、移る元の枠に写しを置く。
// 移る先の枠は本物の盤面が覆うので、名前と矢印だけを持つ。
function PhaseTransitionWorld({
  from,
  to,
  copy,
}: {
  from: ActivePhaseTransition["from"];
  to: ActivePhaseTransition["to"];
  copy: HTMLElement;
}) {
  const tLocation = useTranslations("app.boardLocation");
  return (
    <div className={styles.world} aria-hidden="true">
      <div className={styles.zoom}>
        <div className={styles.pan}>
          {PHASE_NUMBERS.map((phase) => (
            <section
              key={phase}
              className={styles.frame}
              data-phase={phase}
              data-role={
                phase === from ? "from" : phase === to ? "to" : undefined
              }
              style={{ "--index": phase - 1 } as CSSProperties}
              aria-hidden={phase === from ? true : undefined}
              inert={phase === from ? true : undefined}
            >
              <p className={styles.frameLabel}>
                {PHASE_MARKERS[phase]}{" "}
                {tLocation(
                  `phaseNames.${phase}` as Parameters<typeof tLocation>[0],
                )}
              </p>
              {phase === from ? (
                <div
                  className={styles.boardCopy}
                  // PhaseTransitionOverlay が、運び始める位置をここから測る。
                  data-phase-transition-copy=""
                  ref={(host) => {
                    if (host && host.firstChild !== copy)
                      host.replaceChildren(copy);
                  }}
                />
              ) : null}
              {phase < 3 && <span className={styles.arrow} />}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

// 本物の盤面を、見た目だけの写しにする。写しが本物と取り違えられないよう、
// 検索の目印（data-testid）・ページ内で一つのはずの id・フォームの組（name）を外す。
// SVG の id は図形の参照（url(#…)）に使うので残す。動きの途中の演出は終わった姿で止める。
function copyBoard(board: HTMLElement): HTMLElement {
  const copy = document.createElement("div");
  copy.className = styles.boardCopyContent;
  for (const child of board.childNodes) copy.append(child.cloneNode(true));
  for (const element of copy.querySelectorAll("*")) {
    element.removeAttribute("data-testid");
    element.removeAttribute("name");
    element.removeAttribute("autofocus");
    if (!(element instanceof SVGElement)) element.removeAttribute("id");
  }
  return copy;
}
