// 参加者が送れる操作の見本。操作を 1 つ足したら、ここに見本が無いと型で落ち、
// 「誰ができるか」の一覧（message-authorization.spec.ts）に必ず載る。
import type { ClientMessage } from "../../contracts/room-protocol";

export const SAMPLE_NOTE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccc01";
export const SAMPLE_OPERATION_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01";
const SAMPLE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddd01";
const SAMPLE_USER_ID = "99999999-9999-4999-8999-999999999999";

const noteId = SAMPLE_NOTE_ID;
const operationId = SAMPLE_OPERATION_ID;
const position = { x: 50, y: 50 };
const expectedPhase = { kind: "step", phase: 1, step: 1 } as const;
const phase = { expectedPhase, expectedRevision: 0 };
const shape = {
  id: SAMPLE_ID,
  kind: "text",
  ...position,
  text: "見本",
  size: "m",
  color: "black",
  opacity: 100,
} as const;

export const CLIENT_MESSAGE_SAMPLES: {
  [T in ClientMessage["type"]]: Omit<
    Extract<ClientMessage, { type: T }>,
    "type"
  >;
} = {
  "adoption-focus:update": { noteId },
  "ai-request:cancel": { id: SAMPLE_ID },
  "ai-request:create": {
    request: { kind: "stitch-prompt", message: "見本", draft: "" },
  },
  "branch:connect": { parentId: noteId, childId: SAMPLE_ID },
  "branch:disconnect": { childId: noteId },
  "branch:grow": { parentId: noteId, content: "見本", operationId },
  "card-request:cancel": { id: SAMPLE_ID },
  "card-request:create": { request: { kind: "card", cardId: SAMPLE_ID } },
  "cursor:leave": {},
  "cursor:update": position,
  "decision:clear": { noteId },
  "demo:fill": { expectedPhaseRevision: 0 },
  "demo:notes:add": { set: "hackathon" },
  "demo:setup": { theme: "lunch" },
  "free-investment:close": { presentationId: SAMPLE_ID },
  "free-investment:set": {
    presentationId: SAMPLE_ID,
    turnIndex: 0,
    amount: 1,
  },
  "free-presentation:advance": { revision: SAMPLE_ID, outcome: "done" },
  "free-presentation:reorder": { revision: SAMPLE_ID, order: [] },
  "free-presentation:start": {},
  "free-presentation:stop": { presentationId: SAMPLE_ID },
  "graph-card:move": { cardId: SAMPLE_ID, ...position },
  "group:arrange": { operationId, mode: "group", noteIds: [noteId] },
  "group:auto:apply": { operationId, expectedPhaseRevision: 0 },
  "group:auto:prepare": {},
  "group:auto:preview": { operationId, expectedPhaseRevision: 0 },
  "group:create": {
    group: {
      id: SAMPLE_ID,
      name: "見本",
      noteIds: [noteId, SAMPLE_ID],
      createdAt: "2026-12-08T00:00:00.000Z",
      updatedAt: "2026-12-08T00:00:00.000Z",
    },
  },
  "group:delete": { groupId: SAMPLE_ID },
  "group:update-name": { groupId: SAMPLE_ID, name: "見本" },
  "host:transfer": {
    targetUserId: SAMPLE_USER_ID,
    expectedHostRevision: 0,
    operationId,
  },
  "idea-map:resize": { sizeLevel: 1 },
  "image:delete": { imageId: SAMPLE_ID },
  "image:place": {
    placements: [{ imageId: SAMPLE_ID, ...position, width: 100, height: 100 }],
  },
  "image:undelete": { imageId: SAMPLE_ID },
  "member:cycle-avatar": { operationId },
  "member:remove": { targetUserId: SAMPLE_USER_ID, operationId },
  "member:rename": { name: "見本", operationId },
  "note:bring-to-front": { noteId },
  "note:bulk-exclude": { operationId },
  "note:bulk-restore": { operationId },
  "note:comment:add": { noteId, commentId: SAMPLE_ID, body: "見本" },
  "note:comment:delete": { commentId: SAMPLE_ID },
  "note:content-status": { operationId },
  "note:create": { content: "見本", operationId },
  "note:decide": { noteId },
  "note:delete": { noteId },
  "note:drag:end": { noteId, dragId: SAMPLE_ID, position },
  "note:drag:move": { noteId, dragId: SAMPLE_ID, ...position },
  "note:drag:start": { noteId, dragId: SAMPLE_ID },
  "note:duplicate": { noteId, operationId },
  "note:exclude": { noteId, operationId },
  "note:move": { noteId, ...position },
  "note:move:cancel": { operationId },
  "note:move:commit": { operationId, delta: { x: 1, y: 1 } },
  "note:move:inverse": {
    operationId,
    sourceOperationId: SAMPLE_ID,
    expectedTargets: [{ noteId, positionRevision: 0, visibilityRevision: 0 }],
    expectedGroupRevision: 0,
  },
  "note:move:preview": { operationId, delta: { x: 1, y: 1 } },
  "note:move:start": {
    operationId,
    expectedPhaseRevision: 0,
    expectedGroupRevision: 0,
    expectedMapRevision: 0,
    coordinateSpace: "canvas",
    targets: [{ noteId, positionRevision: 0, visibilityRevision: 0 }],
  },
  "note:move:status": { operationId },
  "note:publish": { noteId, ...position, operationId },
  "note:restore": { noteId, operationId },
  "note:search-near": { requestId: SAMPLE_ID, query: "見本" },
  "note:share:status": { operationId },
  "note:undelete": { noteId },
  "note:unpublish": { noteId, operationId },
  "note:update-content": {
    noteId,
    content: "書き換え",
    operationId,
    expectedContentRevision: 0,
    expectedPhaseRevision: 0,
  },
  "note:update-font-size": { noteId, fontSize: 20, operationId },
  "note:vote": { noteId, kind: "objective", operationId },
  "note:vote-remove": { noteId, kind: "objective", operationId },
  "note:vote-reset": { noteId, kind: "objective", operationId },
  "note:vote-sticker:add": {
    noteId,
    stickerId: SAMPLE_ID,
    kind: "objective",
    x: 0.5,
    y: 0.5,
    operationId,
  },
  "note:vote-sticker:move": {
    noteId,
    stickerId: SAMPLE_ID,
    x: 0.5,
    y: 0.5,
    operationId,
  },
  "note:vote-sticker:remove": { stickerId: SAMPLE_ID, operationId },
  "outcome-break:seen": {},
  "outcome-item:move": { item: "map", ...position },
  "outcome:publish": {},
  "phase:hold": { noticeId: SAMPLE_ID },
  "phase:next": phase,
  "phase:ready": { ...phase, ready: true },
  "phase:restart-writing": phase,
  "phase:revote": phase,
  "phase:rollback": phase,
  "phase:runoff": { ...phase, candidateNoteIds: [noteId, SAMPLE_ID] },
  "prd-card:move": position,
  "prd-card:place": position,
  "prd-card:resize": { ...position, width: 400 },
  "presenter-follow:update": { isFollowing: true },
  "reaction:send": { kind: "clap", phaseRevision: 0 },
  "room:board-features": { features: { pen: true }, operationId },
  "room:board-mode": { boardMode: "free", operationId },
  "room:entry-lock": { locked: true, operationId },
  "room:flow-steps": {
    steps: [{ id: "1-1", phase: 1, kind: "write" }],
    operationId,
  },
  "room:idea-map-settings": {
    settings: { axisLabels: null, background: "grid" },
    operationId,
  },
  "room:note-style": { noteStyle: "bubble", operationId },
  "room:recipe-consult": { scene: "見本", operationId },
  "room:rename": { name: "見本", operationId },
  "room:skipped-steps": { skippedSteps: [], operationId },
  "room:start-phase": { startPhase: 3, operationId },
  "room:step-minutes": { step: "1-1", minutes: 5, operationId },
  "shape:add": { shape },
  "shape:delete": { shapeIds: [SAMPLE_ID] },
  "shape:restore": { shapeIds: [SAMPLE_ID] },
  "shape:update": { shapes: [{ ...shape, z: 1 }] },
  "sharing:advance": { revision: SAMPLE_ID, outcome: "done" },
  "sharing:guide": { revision: SAMPLE_ID, reading: false },
  "sharing:reclaim": { revision: SAMPLE_ID },
  "sharing:start": { revision: SAMPLE_ID, durationMs: 60_000 },
  start_phase: {},
  "stitch-prompt:draft": { body: "見本" },
  "stitch-prompt:examples": { operationId },
  "stroke:add": {
    stroke: { id: SAMPLE_ID, color: "black", width: 4, points: [0, 0, 1, 1] },
  },
  "stroke:delete": { strokeId: SAMPLE_ID },
  "stroke:erase": { strokeIds: [SAMPLE_ID] },
  "stroke:restore": { strokeIds: [SAMPLE_ID] },
  "timer:extend": {},
  "timer:pause": {},
  "timer:reset": {},
  "timer:resume": {},
  "timer:start": { durationMs: 60_000 },
  "timer:stop": {},
  "touch-screen:edit": {
    operationId,
    cardId: SAMPLE_ID,
    ops: [{ op: "set", key: "title", text: "見本" }],
  },
  "touch-screen:writing": { writing: null },
  "view:update": {
    view: { coordinateSpace: "canvas", centerX: 0, centerY: 0, zoom: 1 },
  },
  "word-swaps:open": { requestId: SAMPLE_ID },
};

export function sampleMessage(type: ClientMessage["type"]): ClientMessage {
  return { type, ...CLIENT_MESSAGE_SAMPLES[type] } as ClientMessage;
}

export const CLIENT_MESSAGE_TYPES = Object.keys(
  CLIENT_MESSAGE_SAMPLES,
) as ClientMessage["type"][];
