// 参加者の操作 1 つずつの決まり。「何を変える操作か」「いつ受けるか」をここだけに書く。
// 操作を足して MESSAGE_RULES に行を書き忘れると、型で落ちる。盤面を変える操作は、受ける工程の表
// （このファイルの後半）にも足すまで、どの工程でも断られる。
// SQL を読まない純粋な判定だけを置く。今のルームの状態と合わせて断るのは message-gate.ts。
// 付箋の作者・公開範囲の判定は、付箋を読む各処理（visibleTo を通す canEdit など）が行う。
import { isIdeaValueFeasibilityMapCoordinate } from "../../contracts/board";
import {
  getRoomPhaseLabel,
  isLobby,
  isPersonalWritingStep,
  type PHASE_STEP_COUNTS,
  type RoomPhase,
  stepKindOf,
} from "../../contracts/phase";
import { PHASE_NUMBERS, type StepKind } from "../../contracts/room-flow";
import type { ClientMessage } from "../../contracts/room-protocol";
import {
  DEFAULT_START_PHASE,
  type StartPhase,
} from "../../contracts/start-phase";

type MessageType = ClientMessage["type"];

type CommonRule = {
  /** 終わったルームでも、入口で断らず処理が答える。 */
  afterClose?: true;
  /**
   * 毎秒数十件届き、位置も票も確定しない（ドラッグの途中位置が書くのは移動のロックの期限だけ）。
   * アカウントへの参加確認（別の Durable Object への往復）を 1 件ずつ待つと、往復が送る間隔より
   * 遅いとき接続ごとの列に溜まり、見ている側で動きが大きく遅れて再生される。参加者であることは
   * この後で確かめ、移動は開始と確定のときに参加確認を通す。確定する操作には付けない。
   */
  transient?: true;
};

/** 盤面（付箋・票・グループ・決定・図形など）を変える操作。下で外さない限り、タイマー・採用確定・工程の判定を通る。 */
type BoardRule = CommonRule & {
  changesBoard: true;
  /** 盤面を変えるが、タイマーが止まっていても受ける。 */
  withoutTimer?: true;
  /** 盤面を変えるが、採用を確定した後も受ける（配置・重なり順と、決定の取り消し）。 */
  afterDecision?: true;
  /** グループの中身か名前を変える。投票・2軸・決定を通った後の整理では受けない。 */
  changesGroups?: true;
  /** 断る理由を、処理が照会できる結果として保存する。タイマー・採用確定・工程では入口で断らない。 */
  savesRefusal?: true;
};

/** 盤面を変えない操作。盤面の判定を通らないので、それを外す印は付けられない。 */
type OtherRule = CommonRule & {
  changesBoard: false;
  withoutTimer?: never;
  afterDecision?: never;
  changesGroups?: never;
  savesRefusal?: never;
};

type MessageRule = BoardRule | OtherRule;

const BOARD: BoardRule = { changesBoard: true };
const OTHER: OtherRule = { changesBoard: false };
// 採用結果は固定し、共有付箋の配置・重なり順だけは引き続き変更できる。
const PLACEMENT: BoardRule = { changesBoard: true, afterDecision: true };
const GROUPS: BoardRule = { changesBoard: true, changesGroups: true };
// 本流のグループは近さで決まるので、付箋の移動もグループを変える操作に数える。
const MOVE: BoardRule = { ...PLACEMENT, changesGroups: true };
const STATUS: OtherRule = { changesBoard: false, afterClose: true };

const MESSAGE_RULES: Record<MessageType, MessageRule> = {
  "note:create": BOARD,
  "note:publish": BOARD,
  "note:unpublish": BOARD,
  "note:update-content": BOARD,
  "note:update-font-size": { ...BOARD, withoutTimer: true },
  "note:move:inverse": { ...PLACEMENT, afterClose: true, savesRefusal: true },
  "note:move:start": MOVE,
  "note:move:preview": { ...MOVE, transient: true },
  "note:move:commit": MOVE,
  "note:move": MOVE,
  "note:bring-to-front": PLACEMENT,
  "note:duplicate": BOARD,
  "note:drag:start": MOVE,
  "note:drag:move": MOVE,
  "note:drag:end": MOVE,
  "note:exclude": BOARD,
  "note:restore": BOARD,
  "note:bulk-exclude": BOARD,
  "note:bulk-restore": BOARD,
  "note:delete": BOARD,
  "note:undelete": BOARD,
  "note:vote": BOARD,
  "note:vote-reset": BOARD,
  "note:vote-remove": BOARD,
  "note:vote-sticker:add": BOARD,
  "note:vote-sticker:move": BOARD,
  "note:vote-sticker:remove": BOARD,
  "note:decide": BOARD,
  "decision:clear": { ...BOARD, afterDecision: true },
  "group:create": GROUPS,
  "group:update-name": GROUPS,
  "group:delete": GROUPS,
  "group:auto:apply": GROUPS,
  "group:arrange": GROUPS,
  "demo:notes:add": BOARD,
  "idea-map:resize": { ...BOARD, withoutTimer: true },
  "stroke:add": BOARD,
  "stroke:delete": BOARD,
  "stroke:erase": BOARD,
  "stroke:restore": BOARD,
  "shape:add": BOARD,
  "shape:update": BOARD,
  "shape:delete": BOARD,
  "shape:restore": BOARD,
  "image:place": BOARD,
  "image:delete": BOARD,
  "image:undelete": BOARD,
  "branch:grow": BOARD,
  "branch:connect": BOARD,
  "branch:disconnect": BOARD,
  // 付箋のコメント（ADR 0070）は付箋の位置・票・決定を変えないので、盤面の操作に数えない
  // （タイマーが止まっている間・決めた後も書ける）。書ける所は note-comments.ts が確かめる。
  "note:comment:add": OTHER,
  "note:comment:delete": OTHER,
  "reaction:send": OTHER,
  "cursor:update": { ...OTHER, transient: true },
  "view:update": { ...OTHER, transient: true },
  "presenter-follow:update": OTHER,
  "note:share:status": STATUS,
  "note:move:status": STATUS,
  "group:auto:prepare": OTHER,
  "group:auto:preview": OTHER,
  "note:search-near": OTHER,
  "word-swaps:open": OTHER,
  "note:move:cancel": OTHER,
  "note:content-status": OTHER,
  "cursor:leave": OTHER,
  "adoption-focus:update": OTHER,
  "host:transfer": OTHER,
  "member:remove": OTHER,
  "room:rename": OTHER,
  "room:entry-lock": OTHER,
  "room:step-minutes": OTHER,
  "room:idea-map-settings": OTHER,
  "room:skipped-steps": OTHER,
  "room:flow-steps": OTHER,
  "room:recipe-consult": OTHER,
  "stitch-prompt:draft": OTHER,
  "outcome-break:seen": OTHER,
  "stitch-prompt:examples": OTHER,
  // PRD の札は自由な盤面で時計に関係なく置ける。書ける人は prd-card.ts の canEdit で確かめる。
  "prd-card:place": OTHER,
  "prd-card:move": OTHER,
  "prd-card:resize": OTHER,
  // 元の成果の AI のカードの置き場所も同じ。書ける人は continuation-board-positions.ts の canEdit で確かめる。
  "graph-card:move": OTHER,
  "outcome-item:move": OTHER,
  "touch-screen:edit": OTHER,
  "touch-screen:writing": OTHER,
  "ai-request:create": OTHER,
  "ai-request:cancel": OTHER,
  "card-request:create": OTHER,
  "card-request:cancel": OTHER,
  "free-presentation:start": OTHER,
  "free-presentation:reorder": OTHER,
  "free-presentation:advance": OTHER,
  "free-presentation:stop": OTHER,
  "free-investment:set": OTHER,
  "free-investment:close": OTHER,
  "room:board-mode": OTHER,
  "room:start-phase": OTHER,
  // デモの見本は、今のステップで入れてよいかを demo-room.ts が確かめる。
  "demo:setup": OTHER,
  "demo:fill": OTHER,
  "room:board-features": OTHER,
  "room:note-style": OTHER,
  "member:rename": OTHER,
  "member:cycle-avatar": OTHER,
  start_phase: OTHER,
  "phase:rollback": OTHER,
  "phase:next": OTHER,
  "phase:hold": OTHER,
  "phase:ready": OTHER,
  "outcome:publish": { ...OTHER, afterClose: true },
  "phase:restart-writing": OTHER,
  "phase:revote": OTHER,
  "phase:runoff": OTHER,
  "sharing:start": OTHER,
  "sharing:advance": OTHER,
  "sharing:reclaim": OTHER,
  "sharing:guide": OTHER,
  "timer:start": OTHER,
  "timer:pause": OTHER,
  "timer:resume": OTHER,
  "timer:extend": OTHER,
  "timer:stop": OTHER,
  "timer:reset": OTHER,
};

// WebSocket を直接送られても状態が変わらないよう、変更系メッセージを
// message-gate.ts で一元的に判定する。
export function isBoardMutation(message: ClientMessage): boolean {
  return MESSAGE_RULES[message.type].changesBoard;
}

export function ruleOf(message: ClientMessage): MessageRule {
  return MESSAGE_RULES[message.type];
}

// フリーボードは白板として、付箋を書く・直す・動かす・消すこと、ペンで描く・消すこと、枝を伸ばす・つなぐ・外すこと、
// シールを貼る・動かす・外すこと（投票はいつでも入って抜けられる板の上の道具）を許す。
// 選んだ付箋をグループにする・名前を変える・解くことも許す（近さで自動にまとめはしない）。
// 決定・除外は流れに沿って進めるときの操作なので受けない。
const FREE_BOARD_MUTATIONS: readonly ClientMessage["type"][] = [
  // AI でグループ分けの「これにする」。押した人が案を見た後に送る。
  "group:auto:apply",
  // 選んだ付箋をグループにして、重心のあたりへ寄せる（group-arrange.ts）。
  "group:arrange",
  "note:create",
  "note:update-content",
  "note:update-font-size",
  "note:move",
  "note:bring-to-front",
  "note:duplicate",
  "note:drag:start",
  "note:drag:move",
  "note:drag:end",
  "note:delete",
  // 消した本人が、消した付箋を元に戻す（控えは note-undelete.ts）。
  "note:undelete",
  "stroke:add",
  "stroke:delete",
  "stroke:erase",
  "stroke:restore",
  // 図形・線・矢印・文字を置く・直す・消す・戻す（board-shapes.ts）。
  "shape:add",
  "shape:update",
  "shape:delete",
  "shape:restore",
  // 画面のカードを動かす・並べる・消す・戻す（置くのは HTTP。board-images.ts）。
  "image:place",
  "image:delete",
  "image:undelete",
  "branch:grow",
  "branch:connect",
  "branch:disconnect",
  "note:vote-sticker:add",
  "note:vote-sticker:move",
  "note:vote-sticker:remove",
  "note:vote-remove",
  "group:create",
  "group:update-name",
  "group:delete",
  // 決定は工程ではなく、いつでも入って抜けられるモードで選ぶ。
  "note:decide",
  "decision:clear",
];

// フェーズ×ステップの種類ごとに許す操作（ADR 0045）。同じフェーズの同じ種類は、並びのどこに
// 置いても同じ操作を許す。既定の並びにない組み合わせ（課題の2軸など）は何も許さない。
const allowedBoardMutationsByPhase: {
  [Phase in keyof typeof PHASE_STEP_COUNTS]: Partial<
    Record<StepKind, readonly ClientMessage["type"][]>
  >;
} = {
  1: {
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    group: [
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "group:create",
      "group:update-name",
      "group:auto:apply",
      // 選んだ付箋を人の手でグループにする・解く（group-arrange.ts）。
      "group:arrange",
      "demo:notes:add",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
  2: {
    // Step 2-1（問いの個人執筆）は自分専用付箋の作成・編集・削除だけ。
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    // Step 2-2（共有）は個人執筆済み付箋の publish と、共有後の共同編集。
    // 作成・削除・グループ操作は、フェーズ2の以降のステップでも許可しない。
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
  3: {
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "idea-map:resize",
    ],
    map: [
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "idea-map:resize",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
};

function isIdeaValueFeasibilityMapPositionMessage(
  message: ClientMessage,
): message is Extract<
  ClientMessage,
  {
    type: "note:publish" | "note:move" | "note:drag:move" | "note:drag:end";
  }
> {
  return (
    message.type === "note:publish" ||
    message.type === "note:move" ||
    message.type === "note:drag:move" ||
    message.type === "note:drag:end"
  );
}

// アイデアの共有・2軸・決定では、付箋の位置を2軸の座標として扱う。
function isIdeaValueFeasibilityMappingStep(phase: RoomPhase): boolean {
  const kind = stepKindOf(phase);
  return (
    phase.kind === "step" &&
    phase.phase === 3 &&
    (kind === "share" || kind === "map" || kind === "decide")
  );
}

// 今のステップで許す操作。開始待ち・フリーボードは表を使わないので空。
export function listAllowedBoardMutations(
  phase: RoomPhase,
): readonly ClientMessage["type"][] {
  const kind = stepKindOf(phase);
  if (phase.kind !== "step" || !kind) return [];
  // 既定に無い組み合わせ（問いのグループ化・課題の2軸など、ADR 0045 の自由な並び）は、
  // その種類が既定にあるフェーズと同じ操作を許す。
  return (
    allowedBoardMutationsByPhase[phase.phase]?.[kind] ??
    PHASE_NUMBERS.map(
      (other) => allowedBoardMutationsByPhase[other][kind],
    ).find((allowed) => allowed !== undefined) ??
    []
  );
}

// 変更系メッセージをハンドラより前に判定する。null は許可、文字列は拒否理由。
// author / 可視性の認可は、このゲート通過後に各ハンドラで検証する。
export function getBoardMutationForbiddenMessage(
  phase: RoomPhase,
  message: ClientMessage,
): string | null {
  if (!isBoardMutation(message)) return null;
  if (isNoteMoveTransactionMessage(message))
    return getBoardMutationForbiddenMessage(phase, {
      type: "note:move",
      noteId: "",
      x: 0,
      y: 0,
    });
  if (isLobby(phase)) return "ボード開始前はボードを変更できません。";
  if (phase.kind === "free")
    return FREE_BOARD_MUTATIONS.includes(message.type)
      ? null
      : "フリーボードではこの操作を行えません。";
  if (
    isIdeaValueFeasibilityMappingStep(phase) &&
    isIdeaValueFeasibilityMapPositionMessage(message)
  ) {
    const position =
      message.type === "note:drag:end" ? message.position : message;
    if (
      position &&
      (!isIdeaValueFeasibilityMapCoordinate(position.x) ||
        !isIdeaValueFeasibilityMapCoordinate(position.y))
    ) {
      return `${getRoomPhaseLabel(phase)}では2軸マップ内（0〜100）の位置を指定してください。`;
    }
  }
  const allowed = listAllowedBoardMutations(phase);
  if (allowed.includes(message.type)) return null;
  return `${getRoomPhaseLabel(phase)}ではこの操作を行えません。`;
}

// 最初のステップの下書き（本人専用付箋）だけは、タイマーの開始・終了に関わらず
// 作成・編集・削除できる。最初のステップは 1-1、アイデアから始めたルームは 3-1。
// 可視性と作者の検証は各note handlerで別途行う。
export function isTimerExemptPersonalNoteMutation(
  phase: RoomPhase,
  message: ClientMessage,
  startPhase: StartPhase = DEFAULT_START_PHASE,
): boolean {
  // フリーボードのタイマーは目安なので、付箋の操作はいつでもできる。掴んで動かす
  // note:move:start / preview / commit / inverse は、工程の判定と同じく note:move として扱う。
  if (phase.kind === "free")
    return FREE_BOARD_MUTATIONS.includes(
      isNoteMoveTransactionMessage(message) ? "note:move" : message.type,
    );
  if (
    !(
      phase.kind === "step" &&
      isPersonalWritingStep(phase) &&
      phase.phase === startPhase
    )
  )
    return false;
  switch (message.type) {
    case "note:create":
    case "note:update-content":
    case "note:delete":
      return true;
    default:
      return false;
  }
}

function isNoteMoveTransactionMessage(message: ClientMessage): boolean {
  return (
    message.type === "note:move:inverse" ||
    message.type === "note:move:start" ||
    message.type === "note:move:preview" ||
    message.type === "note:move:commit"
  );
}

// 断る応答に、画面が先に当てた操作の ID を添える操作。
export function optimisticOperationIdOf(
  message: ClientMessage,
): string | undefined {
  switch (message.type) {
    case "host:transfer":
    case "member:remove":
    case "room:rename":
    case "room:entry-lock":
    case "room:step-minutes":
    case "room:idea-map-settings":
    case "room:skipped-steps":
    case "room:flow-steps":
    case "room:recipe-consult":
    case "stitch-prompt:examples":
    case "room:board-mode":
    case "room:start-phase":
    case "room:board-features":
    case "room:note-style":
    case "member:rename":
    case "member:cycle-avatar":
    case "note:create":
    case "note:duplicate":
    case "note:exclude":
    case "note:restore":
    case "note:bulk-exclude":
    case "note:bulk-restore":
    case "note:update-font-size":
    case "note:vote":
    case "note:vote-reset":
    case "note:vote-remove":
    case "note:vote-sticker:add":
    case "note:vote-sticker:move":
    case "note:vote-sticker:remove":
    case "note:move:inverse":
    case "note:move:start":
    case "note:move:preview":
    case "note:move:cancel":
    case "note:move:commit":
    case "note:publish":
    case "note:unpublish":
    case "note:share:status":
    case "note:move:status":
    case "note:update-content":
    case "group:auto:preview":
    case "group:auto:apply":
    case "group:arrange":
    case "touch-screen:edit":
      return message.operationId;
    // 付箋のコメントは楽観しないので操作の ID を付けない。上限などで断ったときは、帯（kind: "failure"）で本人に知らせる。
    default:
      return undefined;
  }
}
