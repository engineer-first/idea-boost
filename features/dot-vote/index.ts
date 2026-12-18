// dot-vote feature の公開境界。外から使えるのはここに並ぶものだけ。
export { DotVotePalette } from "./containers/dot-vote-palette";
export type {
  DotVoteFeedback,
  DotVotePhase,
  DotVoteRemaining,
  VoteDisplayMode,
} from "./logic/dot-vote";
export {
  DOT_VOTE_CRITERIA,
  dotVoteGuidance,
  dotVoteLabels,
  dotVotePhaseOf,
  dotVoteStickerName,
  keyboardVoteStickerPosition,
} from "./logic/dot-vote";
export type { VoteBadgeRect, VoteBadgeStampCorner } from "./logic/vote-badge";
export {
  placeVoteBadge,
  VOTE_BADGE_HEIGHT,
  VOTE_BADGE_STAMP_SHIFT,
  voteBadgeRect,
  voteBadgeWidth,
} from "./logic/vote-badge";
export {
  DotVoteSticker,
  DotVoteStickerImage,
} from "./molecules/dot-vote-sticker";
