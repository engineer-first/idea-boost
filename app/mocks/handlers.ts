import { completedRoomHandlers } from "./completed-rooms";
import { outcomeFollowThroughHandlers } from "./outcome-follow-through";
import { outcomePrdHandlers } from "./outcome-prd";
import { outcomeReflectionHandlers } from "./outcome-reflection";
import { sharedOutcomeHandlers } from "./shared-outcomes";
export const handlers = [
  ...sharedOutcomeHandlers,
  ...completedRoomHandlers,
  ...outcomeReflectionHandlers,
  ...outcomeFollowThroughHandlers,
  ...outcomePrdHandlers,
];
