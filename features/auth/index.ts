// auth feature（ログイン・ログアウト・OAuth コールバック支援）の公開境界。
// lib/session（Cookie / JWT の発行・検証）はインフラとして別レイヤーに置き、
// ここは「ログイン UI と認証フローの配線」だけを持つ。

export type { AccountLinkResult } from "@/contracts/account-link";
export { AccountDeletion } from "./containers/account-deletion";
export { AccountDeletionMenuItem } from "./containers/account-deletion-menu-item";
export { LoginChoice } from "./containers/login-choice";
export { SignOutControl } from "./containers/sign-out-control";
export {
  type AccountDeletionResult,
  deleteAccount,
} from "./logic/account-deletion-actions";
export {
  ACCOUNT_DELETION_KEPT,
  ACCOUNT_DELETION_REMOVED,
  GUEST_AUTO_DELETION_NOTE,
} from "./logic/account-deletion-copy";
export { completeGoogleAccountLink } from "./logic/account-link";
export { startGoogleAccountLink } from "./logic/account-link-actions";
export { classifyAccountLinkCallback } from "./logic/account-link-callback";
export { parseAccountLinkResult } from "./logic/account-link-copy";
export { accountLinkResultPath } from "./logic/account-link-redirects";
export {
  signInWithDevPassword,
  signInWithGoogle,
  signOut,
} from "./logic/actions";
export {
  type DisplayNameResult,
  loadDisplayName,
} from "./logic/display-name-actions";
export { isEmailVerified } from "./logic/google-claims";
export { prepareGuestIdentity } from "./logic/guest-identity-actions";

export {
  type GuestRoomEntryResult,
  refreshAccountRoomEntry,
  refreshGuestRoomEntry,
} from "./logic/guest-room-entry-actions";

export { getLoginPath, sanitizeNextPath } from "./logic/redirects";
export {
  RoomAdmissionContext,
  RoomArrivalContext,
} from "./logic/room-admission-context";
export {
  bindRoomEntryContinuation,
  consumeRoomEntry,
  consumeRoomResume,
  startRoomReauthentication,
} from "./logic/room-reauthentication";
export { useDisplayName } from "./logic/use-display-name";
export { AccountLinkSection } from "./molecules/account-link-section";
export { DisplayNameDialog } from "./molecules/display-name-dialog";
