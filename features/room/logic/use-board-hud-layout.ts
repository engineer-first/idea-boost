import { type RefObject, useEffect, useState } from "react";
import {
  isPersonalWritingStep,
  isPhaseStep,
  type RoomPhase,
} from "@/contracts/phase";
import { getSettledRect } from "./settled-rect";

// 盤面の上に重ねる部品（下の操作の箱・ヒントくんと吹き出し・中央のステップの部品・マイ付箋の枠）の
// 置き場所を、実際の大きさから決めて CSS の変数に書く。大きさが変わる物は ResizeObserver で見張る。

const WORKSPACE_HEADER_SURFACES = [
  "board-context-hud",
  "board-control-hud",
  "board-connection-slot",
  "phase-step-trail",
] as const;
const HELP_PANEL = '[data-testid="board-help-panel"] > div';
const CHARACTER = '[data-testid="board-character"]';
const CHARACTER_BUBBLE = '[data-testid="board-character-bubble"]';
// 共有のステップでステップの部品の下に出る、発表者の帯（誰の順番か）。
const PRESENTER = '[data-testid="sharing-current-presenter"]';
const REFERENCES = [
  '[data-testid="board-context-references"]',
  HELP_PANEL,
] as const;
const BOTTOM_SURFACES = [
  ["board-tools-hud", "--board-tools-height"],
  ["phase-loop-hud", "--board-phase-hud-height"],
  ["idea-map-size-controls-hud", "--board-map-hud-height"],
  ["vote-palette-hud", "--board-vote-hud-height"],
  ["private-notes-toolbar", "--board-private-toolbar-height"],
] as const;

// フェーズの変わり目の動きの間は、盤面（ヒントくんを含む）を縮めて横に動かしている。
// 上の HUD の置き場所は、動き終えたときの位置で測る（動きの途中で測り直しても崩さない）。
const settledRectOf = (element: Element | null | undefined) =>
  element ? getSettledRect(element) : undefined;

// 付箋の層が使わない変数は、使う入れ物（左上の欄・ヒントくん）へ書く。根元へ書くと付箋の層まで
// 引き継がれ、書いた後に寸法を読むたびに付箋を含む中身全部のスタイルを計算し直させる。
function setVariable(root: HTMLElement, name: string, value: string): void {
  const holder = /^--board-(step-bar|context-top)/.test(name)
    ? root.querySelector<HTMLElement>('[data-testid="board-header-row"]')
    : /^--board-(location-(top|right|bottom)|character-)/.test(name)
      ? root.querySelector<HTMLElement>('[data-testid="board-character-slot"]')
      : root;
  holder?.style.setProperty(name, value);
}

/** モバイルで画面下に積む HUD の実高。固定マップ上の操作 UI は画面下を占有しない。 */
function reserveBottomSurfaces(
  root: HTMLElement,
  phase: RoomPhase,
  isIdeaMapWorkspaceStep: boolean,
): void {
  for (const [testId, property] of BOTTOM_SURFACES) {
    if (isIdeaMapWorkspaceStep && testId === "idea-map-size-controls-hud") {
      setVariable(root, property, "0px");
      continue;
    }
    if (
      testId === "idea-map-size-controls-hud" &&
      (phase.kind !== "step" || phase.phase !== 3)
    ) {
      setVariable(root, property, "0px");
      continue;
    }
    const element = root.querySelector<HTMLElement>(
      testId === "phase-loop-hud"
        ? // 下中央の帯は、フォローの帯だけのとき（presenter-view-hud）も同じ場所を占める。
          '[data-testid="phase-loop-hud"], [data-testid="presenter-view-hud"]'
        : `[data-testid="${testId}"]`,
    );
    setVariable(root, property, `${settledRectOf(element)?.height ?? 0}px`);
  }
}

type CharacterPlacement = {
  isWideBoard: boolean;
  /** 発表中、ヒントくんが左上の角に居続ける。 */
  characterStays: boolean;
  characterMessage: string | null;
  sharingPresenterIndex: number | null;
};

/** ヒントくんと吹き出し、中央のステップの部品、左の列の始まりを、互いに隠れない所に置く。 */
function placeCharacterAndStepBar(
  root: HTMLElement,
  {
    isWideBoard,
    characterStays,
    characterMessage,
    sharingPresenterIndex,
  }: CharacterPlacement,
): void {
  // 先生は広い画面では現在地カードの右隣、スマホでは真下に置く。
  const locationCard = root.querySelector<HTMLElement>(
    '[data-testid="board-location-slot"]',
  );
  const locationBounds = settledRectOf(locationCard);
  // スマホは決定事項の参照が現在地の下に積まれるため、先生はその下に置いて参照を隠さない。
  // 個人作業も同じ。マイ付箋の欄は先生と吹き出しの下から始まる（下の --board-private-expanded-top）。
  const references = root.querySelector<HTMLElement>(
    '[data-testid="board-context-references"]',
  );
  const referencesBottom =
    window.innerWidth < 640 &&
    references &&
    references.getClientRects().length > 0
      ? getSettledRect(references).bottom
      : 0;
  setVariable(root, "--board-location-top", `${locationBounds?.top ?? 12}px`);
  setVariable(
    root,
    "--board-location-right",
    `${locationBounds?.right ?? 372}px`,
  );
  // 決定事項を札だけにすると、右隣のヒントの欄のほうが下まで伸びることがある。
  // 先生と吹き出しはヒントの欄の下にも置き、欄を隠さない。
  const helpPanel = root.querySelector<HTMLElement>(
    '[data-testid="board-help-panel"]',
  );
  const helpBottom =
    window.innerWidth < 640 &&
    helpPanel &&
    helpPanel.getClientRects().length > 0
      ? getSettledRect(helpPanel).bottom
      : 0;
  setVariable(
    root,
    "--board-location-bottom",
    `${Math.ceil(Math.max(locationBounds?.bottom ?? 68, referencesBottom, helpBottom))}px`,
  );
  // 「進め方」は現在地カードの中にあるため、吹き出しは先生の右隣に出す。
  const rem =
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
    16;
  setVariable(root, "--board-character-bubble-max-width", `${22 * rem}px`);
  setVariable(root, "--board-character-bubble-white-space", "nowrap");
  // 広い画面（900px〜）では、中央のステップの部品を左上のヒントくんと右上の操作群の間に置く。
  // 間に入り切らないときは操作群の下の段へ下げる（#1680 案B）。
  const header = root.querySelector<HTMLElement>(
    '[data-testid="board-header-row"]',
  );
  // 左上に決定事項のカード（2・3 フェーズ）があるときは、カードを押し下げずにヒントくんをその右隣に置く。
  // 発表中は居続けるので角に置き、カードをその下へ送る。右隣に居続けると、1100px 前後で
  // 中央のステップの部品が 1 段下がり、吹き出しが発表者の帯に届く。
  const contextReferences = root.querySelector<HTMLElement>(
    '[data-testid="board-context-references"]',
  );
  const characterBesideReferences =
    isWideBoard &&
    !characterStays &&
    contextReferences !== null &&
    contextReferences.getClientRects().length > 0;
  const contextColumnRight =
    settledRectOf(
      root.querySelector<HTMLElement>('[data-testid="board-context-column"]'),
    )?.right ?? 0;
  setVariable(
    root,
    "--board-character-left",
    characterBesideReferences
      ? `${Math.ceil(contextColumnRight + 0.75 * rem)}px`
      : "0.75rem",
  );
  const stepBar = root.querySelector<HTMLElement>(
    '[data-testid="board-step-bar"]',
  );
  if (header && stepBar && isWideBoard) {
    const headerBounds = getSettledRect(header);
    const hud = settledRectOf(
      root.querySelector<HTMLElement>('[data-testid="board-control-hud"]'),
    );
    const guide = settledRectOf(root.querySelector<HTMLElement>(CHARACTER));
    const gap = 0.75 * rem;
    const barWidth = stepBar.offsetWidth;
    const minLeft = guide ? guide.right - headerBounds.left + gap : 0;
    const maxRight = hud
      ? hud.left - headerBounds.left - gap
      : headerBounds.width;
    const centered = (headerBounds.width - barWidth) / 2;
    const fitsTopRow = maxRight - minLeft >= barWidth;
    const clamp = (value: number, min: number, max: number) =>
      Math.max(min, Math.min(value, max));
    const barTop =
      fitsTopRow || !hud ? 0 : hud.bottom - headerBounds.top + 0.5 * rem;
    const barLeft = clamp(
      centered,
      minLeft,
      Math.max(
        minLeft,
        (fitsTopRow ? maxRight : headerBounds.width) - barWidth,
      ),
    );
    setVariable(root, "--board-step-bar-top", `${barTop}px`);
    setVariable(root, "--board-step-bar-left", `${barLeft}px`);
    setVariable(root, "--board-step-bar-center", `${barLeft + barWidth / 2}px`);
    setVariable(
      root,
      "--board-step-bar-bottom",
      `${Math.ceil(barTop + stepBar.offsetHeight + 0.5 * rem)}px`,
    );
  }
  // 広い画面で右隣に右上の操作群までの余地が無いときは、吹き出しを先生の真下へ出し、
  // 「個人に戻って書き足す」などの操作名を隠さない。操作群の位置は動かさない。
  // 個人で書く工程も同じにする。吹き出しは書き込み欄より上に収まり、欄の位置は動かさない。
  const characterBounds =
    window.innerWidth >= 640 && characterMessage
      ? settledRectOf(root.querySelector<HTMLElement>(CHARACTER))
      : undefined;
  const characterBubble = characterBounds
    ? root.querySelector<HTMLElement>(CHARACTER_BUBBLE)
    : null;
  const controlBounds = settledRectOf(
    root.querySelector<HTMLElement>('[data-testid="board-control-hud"]'),
  );
  const besideGap = 0.375 * rem;
  // 中央のステップの部品も、右隣に出した吹き出しと同じ段にあれば右隣の余地の終わりとして扱う。
  // 部品が下の段へ回っているとき（幅 1024 の 3-1 など）は、吹き出しの右隣を塞がない。
  const besideBubbleBottom = characterBounds
    ? characterBounds.top +
      0.25 * rem +
      (characterBubble?.offsetHeight ?? characterBounds.height)
    : 0;
  const stepBarBounds =
    stepBar && stepBar.getClientRects().length > 0
      ? getSettledRect(stepBar)
      : undefined;
  const besideRight =
    controlBounds && characterBounds
      ? Math.min(
          controlBounds.top < characterBounds.bottom &&
            controlBounds.right > characterBounds.right
            ? controlBounds.left - 0.5 * rem
            : window.innerWidth - 0.75 * rem,
          stepBarBounds &&
            stepBarBounds.top < besideBubbleBottom &&
            stepBarBounds.left > characterBounds.left
            ? stepBarBounds.left - 0.5 * rem
            : Number.POSITIVE_INFINITY,
        )
      : Number.POSITIVE_INFINITY;
  // 広い画面で左上のヒントくんの右隣に少し余地があれば、真下へ回さず吹き出しを折り返して収める。
  const besideAvailable = characterBounds
    ? besideRight - characterBounds.right - besideGap
    : Number.POSITIVE_INFINITY;
  // 折り返すと吹き出しが縦に伸び、下の段へ回ったステップの部品にも届きうる。
  // 折り返す幅は、段にかかわらずステップの部品の左端までに収める。
  // 共有のステップでは、その下に出る発表者の帯の左端にも収める（#1705）。
  const presenter =
    sharingPresenterIndex === null
      ? null
      : root.querySelector<HTMLElement>(PRESENTER);
  const presenterBounds =
    presenter && presenter.getClientRects().length > 0
      ? getSettledRect(presenter)
      : undefined;
  const wrapAvailable = characterBounds
    ? Math.min(
        besideRight,
        stepBarBounds && stepBarBounds.left > characterBounds.left
          ? stepBarBounds.left - 0.5 * rem
          : Number.POSITIVE_INFINITY,
        presenterBounds && presenterBounds.left > characterBounds.left
          ? presenterBounds.left - 0.5 * rem
          : Number.POSITIVE_INFINITY,
      ) -
      characterBounds.right -
      besideGap
    : Number.POSITIVE_INFINITY;
  const wrapsBubbleBeside =
    isWideBoard &&
    characterBubble !== null &&
    characterBubble.offsetWidth > besideAvailable &&
    wrapAvailable >= 12 * rem;
  if (wrapsBubbleBeside) {
    setVariable(
      root,
      "--board-character-bubble-max-width",
      `${Math.floor(wrapAvailable)}px`,
    );
  }
  setVariable(
    root,
    "--board-character-bubble-white-space",
    wrapsBubbleBeside ? "normal" : "nowrap",
  );
  const placesBubbleBelow =
    !wrapsBubbleBeside &&
    characterBounds !== undefined &&
    characterBubble !== null &&
    characterBounds.right + besideGap + characterBubble.offsetWidth >
      besideRight;
  if (placesBubbleBelow && characterBounds && characterBubble) {
    // 広い画面で左上のヒントくんの真下に出すときは、左の列の幅に収めて中央の案内にかけない。
    if (isWideBoard && !characterBesideReferences && contextColumnRight > 0) {
      // 居続ける間は、ステップの部品と発表者の帯の左の空きに収め、決定事項をその下へ送る。
      const columnRight = characterStays
        ? Math.min(
            contextColumnRight,
            (stepBarBounds?.left ?? Number.POSITIVE_INFINITY) - 0.5 * rem,
            (presenterBounds?.left ?? Number.POSITIVE_INFINITY) - 0.5 * rem,
          )
        : contextColumnRight;
      const columnWidth = columnRight - characterBounds.left;
      if (characterBubble.offsetWidth > columnWidth) {
        setVariable(
          root,
          "--board-character-bubble-max-width",
          `${Math.floor(columnWidth)}px`,
        );
        setVariable(root, "--board-character-bubble-white-space", "normal");
      }
    }
    const controlBottom =
      controlBounds &&
      controlBounds.top < characterBounds.bottom &&
      controlBounds.right > characterBounds.left
        ? controlBounds.bottom - characterBounds.top
        : 0;
    // 上部中央のステップの部品（現在地）も隠さないよう、横に重なるならその下へ出す。
    const trail = root.querySelector<HTMLElement>(
      '[data-testid="board-step-bar"]',
    );
    const trailBounds =
      trail && trail.getClientRects().length > 0
        ? getSettledRect(trail)
        : undefined;
    const trailBottom =
      trailBounds &&
      trailBounds.left < characterBounds.left + characterBubble.offsetWidth &&
      trailBounds.right > characterBounds.left
        ? trailBounds.bottom - characterBounds.top
        : 0;
    const belowTop =
      Math.max(characterBounds.height, controlBottom, trailBottom) + 0.25 * rem;
    // 共有のステップでは、ステップの部品の下に出る発表者の帯（誰の順番か）も隠さない（#1705）。
    // 帯は下の段にあるので、縦にも届くときだけ帯の下へ出し、届かなければ先生の真下に置く。
    const presenterBottom =
      presenterBounds &&
      presenterBounds.left <
        characterBounds.left + characterBubble.offsetWidth &&
      presenterBounds.right > characterBounds.left &&
      presenterBounds.top - characterBounds.top <
        belowTop + characterBubble.offsetHeight &&
      presenterBounds.bottom - characterBounds.top > belowTop
        ? presenterBounds.bottom - characterBounds.top + 0.25 * rem
        : 0;
    setVariable(
      root,
      "--board-character-bubble-top",
      `${Math.ceil(Math.max(belowTop, presenterBottom))}px`,
    );
    setVariable(root, "--board-character-bubble-left", "0px");
    setVariable(root, "--board-character-bubble-gap", "0px");
  } else {
    setVariable(root, "--board-character-bubble-top", "0.25rem");
    setVariable(root, "--board-character-bubble-left", "100%");
    setVariable(root, "--board-character-bubble-gap", "0.375rem");
  }
  // 広い画面では左上のヒントくん（吹き出しを含む）の下から左の列（決定事項・ヒント）を始める。
  {
    const guide =
      isWideBoard && !characterBesideReferences
        ? root.querySelector<HTMLElement>(CHARACTER)
        : null;
    const guideBounds =
      guide && guide.getClientRects().length > 0
        ? getSettledRect(guide)
        : undefined;
    const bubble =
      guideBounds && characterMessage
        ? root.querySelector<HTMLElement>(CHARACTER_BUBBLE)
        : null;
    // 登場時の拡大率にかかわらず、吹き出しのレイアウト上の下端まで空ける。
    const bubbleBottom =
      guideBounds && bubble
        ? guideBounds.top + bubble.offsetTop + bubble.offsetHeight
        : 0;
    // 居続ける間は、2 行の吹き出しの高さをいつも空け、一言の出入りで決定事項を動かさない。
    const reservedBottom =
      guideBounds && characterStays ? guideBounds.top + 4.25 * rem : 0;
    const headerTop = settledRectOf(header)?.top ?? 0;
    setVariable(
      root,
      "--board-context-top",
      guideBounds
        ? `${Math.ceil(Math.max(guideBounds.bottom, bubbleBottom, reservedBottom) - headerTop + 0.5 * rem)}px`
        : "0px",
    );
  }
}

/**
 * 個人で書くステップの、マイ付箋の枠の上端・左端・書き始めの位置。
 * 2-1 のヒントの雲を収める高さを測ったときは、その高さを返す。
 */
function placePrivateWorkspace(
  root: HTMLElement,
  phase: RoomPhase,
  characterMessage: string | null,
  hmwHintShown: boolean,
): number | undefined {
  const frame = root.querySelector<HTMLElement>('[data-testid="board-frame"]');
  if (frame) {
    const isDesktop = window.innerWidth >= 640;
    const visibleBounds = (selector: string): DOMRect | null => {
      const element = root.querySelector<HTMLElement>(selector);
      return !element ||
        element.getClientRects().length === 0 ||
        getComputedStyle(element).visibility === "hidden"
        ? null
        : getSettledRect(element);
    };
    // 枠は画面に固定して置くので、ページの上端からの位置で測る。iPhone はキーボードを開いている間
    // ページごと上へずらすため、画面からの位置のままだと、閉じた後に欄が上の操作へ重なる。
    const pageTop = document.documentElement.getBoundingClientRect().top;
    let headerBottom = getSettledRect(frame).top;
    for (const testId of WORKSPACE_HEADER_SURFACES) {
      // デスクトップの上端は最上段の現在地と上部メニューの真下で決め、
      // 接続案内・決定事項・開いた現在地カードはエリアの前面に重ねる。
      // 現在地は閉じた寸法を予約する枠で測る。モバイルは縦に積んだ欄の下から始める。
      const bounds = visibleBounds(
        testId === "board-context-hud" && isDesktop
          ? '[data-testid="board-location-slot"]'
          : `[data-testid="${testId}"]`,
      );
      if (!bounds) continue;
      if (testId === "board-connection-slot") {
        if (isDesktop) continue;
        // 通常の接続案内1行を予約し、同期完了で執筆位置を動かさない。
        headerBottom = Math.max(
          headerBottom,
          bounds.top + Math.max(38, bounds.height),
        );
        continue;
      }
      headerBottom = Math.max(headerBottom, bounds.bottom);
    }
    // 左の列を空けないステップ（1-1）では、現在地の下のテーマ表示と入力欄を重ねない。
    const reservesContextColumn =
      isPhaseStep(phase, 2, 1) || isPhaseStep(phase, 3, 1);
    if (isDesktop && !reservesContextColumn) {
      headerBottom = Math.max(
        headerBottom,
        visibleBounds('[data-testid="board-room-theme"]')?.bottom ?? 0,
      );
    }
    if (!isDesktop) {
      const guide = visibleBounds(CHARACTER);
      const bubble = characterMessage
        ? root.querySelector<HTMLElement>(CHARACTER_BUBBLE)
        : null;
      // 登場時の拡大率にかかわらず、吹き出しのレイアウト上の下端まで空ける。
      const bubbleBottom =
        guide && bubble
          ? guide.top + bubble.offsetTop + bubble.offsetHeight
          : 0;
      headerBottom = Math.max(
        headerBottom,
        visibleBounds(HELP_PANEL)?.bottom ?? 0,
        guide?.bottom ?? 0,
        bubbleBottom,
      );
    }
    setVariable(
      root,
      "--board-private-expanded-top",
      `${Math.ceil(headerBottom - pageTop + 12)}px`,
    );
    // デスクトップの2-1・3-1では、左上の決定事項のカードが枠の左上角に
    // かからないよう、枠の左端をカードの右から始める。ヒントの開閉では動かさない。
    const panelLeft =
      isDesktop && reservesContextColumn
        ? (visibleBounds('[data-testid="board-context-references"]')?.right ??
          0)
        : 0;
    setVariable(
      root,
      "--board-private-panel-left",
      panelLeft > 0 ? `${Math.ceil(panelLeft + 12)}px` : "0px",
    );
    // デスクトップでは参照情報の右側から書き始める。
    // 2-1の問いのヒントや3-1の考えるヒントを開閉しても付箋を動かさないよう、
    // 左の列全体を最初から空ける。開いたヒントは列の内側に収まる。
    const workspace = root.querySelector<HTMLElement>(
      '[data-testid="private-notes-toolbar"]',
    );
    const referenceRight = isDesktop
      ? Math.max(
          reservesContextColumn
            ? (visibleBounds('[data-testid="board-context-column"]')?.right ??
                0)
            : 0,
          ...REFERENCES.map((selector) => visibleBounds(selector)?.right ?? 0),
        )
      : 0;
    const referenceInset =
      workspace && referenceRight > 0
        ? referenceRight - getSettledRect(workspace).left + 16
        : 0;
    setVariable(
      root,
      "--board-private-reference-inset",
      `${Math.max(0, Math.ceil(referenceInset))}px`,
    );
    const hintCharacter = root.querySelector<HTMLElement>(
      '[data-testid="hmw-hint-character"]',
    );
    const issueBounds = visibleBounds(
      '[data-testid="board-context-references"]',
    );
    if (hmwHintShown && hintCharacter && issueBounds) {
      // 付箋欄を動かさず、決定課題の下にある空白に合わせて雲だけを収める。
      return Math.max(
        88,
        Math.floor(
          getSettledRect(hintCharacter).bottom - issueBounds.bottom - 112,
        ),
      );
    }
  }
  return undefined;
}

/** 盤面の部品の置き場所を測って決め続ける。戻り値は、2-1 のヒントの雲に使える高さ。 */
export function useBoardHudLayout({
  boardRootRef,
  phase,
  isIdeaMapWorkspaceStep,
  isWideBoard,
  characterStays,
  characterMessage,
  sharingPresenterIndex,
  hmwHintShown,
}: CharacterPlacement & {
  boardRootRef: RefObject<HTMLDivElement | null>;
  phase: RoomPhase;
  isIdeaMapWorkspaceStep: boolean;
  /** 2-1 の問いのヒントを、このステップで 1 度でも出したか。 */
  hmwHintShown: boolean;
}): number | undefined {
  const [hmwHintAvailableHeight, setHmwHintAvailableHeight] =
    useState<number>();
  useEffect(() => {
    const root = boardRootRef.current;
    if (!root) return;
    const update = () => {
      reserveBottomSurfaces(root, phase, isIdeaMapWorkspaceStep);
      placeCharacterAndStepBar(root, {
        isWideBoard,
        characterStays,
        characterMessage,
        sharingPresenterIndex,
      });
      if (!isPersonalWritingStep(phase)) return;
      const hintHeight = placePrivateWorkspace(
        root,
        phase,
        characterMessage,
        hmwHintShown,
      );
      if (hintHeight !== undefined) setHmwHintAvailableHeight(hintHeight);
    };
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    for (const [testId] of BOTTOM_SURFACES) {
      const element = root.querySelector<HTMLElement>(
        `[data-testid="${testId}"]`,
      );
      if (element) observer?.observe(element);
    }
    for (const selector of [
      ...WORKSPACE_HEADER_SURFACES.map((testId) => `[data-testid="${testId}"]`),
      '[data-testid="board-location-slot"]',
      '[data-testid="step-one-onboarding-trigger"]',
      '[data-testid="board-help-panel"]',
      CHARACTER,
      CHARACTER_BUBBLE,
      '[data-testid="board-step-bar"]',
      PRESENTER,
      ...REFERENCES,
    ]) {
      const element = root.querySelector<HTMLElement>(selector);
      if (element) observer?.observe(element);
    }
    update();
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [
    boardRootRef,
    phase,
    isIdeaMapWorkspaceStep,
    hmwHintShown,
    characterMessage,
    // 中央のステップの部品は広い画面でだけ出るので、幅が切り替わったら測り直す。
    isWideBoard,
    // 発表者の帯は共有の開始と順番の交代で出入り・幅が変わるので、測り直す。
    sharingPresenterIndex,
    characterStays,
  ]);
  return hmwHintAvailableHeight;
}
