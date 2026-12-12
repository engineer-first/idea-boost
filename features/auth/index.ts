// auth feature（ログイン・ログアウト・OAuth コールバック支援）の公開境界。
// lib/session（Cookie / JWT の発行・検証）はインフラとして別レイヤーに置き、
// ここは「ログイン UI と認証フローの配線」だけを持つ。

export type { AccountLinkResult } from "@/contracts/account-link";
export {
  AccountDeletion,
  type AccountDeletionProps,
} from "./containers/account-deletion";
export {
  AccountDeletionMenuItem,
  type AccountDeletionMenuItemProps,
} from "./containers/account-deletion-menu-item";
export { LoginChoice, type LoginChoiceProps } from "./containers/login-choice";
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
  type DevAuthState,
  signInWithDevPassword,
  signInWithGoogle,
  signOut,
} from "./logic/actions";
export {
  type DisplayNameResult,
  loadDisplayName,
  saveDisplayName,
} from "./logic/display-name-actions";
export { isEmailVerified } from "./logic/google-claims";
export {
  type PreparedPrincipal,
  type PrepareGuestIdentityResult,
  prepareGuestIdentity,
} from "./logic/guest-identity-actions";

export {
  type GuestRoomEntryResult,
  refreshAccountRoomEntry,
  refreshGuestRoomEntry,
} from "./logic/guest-room-entry-actions";

export { getLoginPath, sanitizeNextPath } from "./logic/redirects";
export {
  RoomAdmissionContext,
  type RoomArrival,
  RoomArrivalContext,
} from "./logic/room-admission-context";
export {
  bindRoomEntryContinuation,
  consumeRoomEntry,
  consumeRoomResume,
  startRoomReauthentication,
} from "./logic/room-reauthentication";
export {
  type DisplayNameControls,
  useDisplayName,
} from "./logic/use-display-name";
export {
  AccountLinkSection,
  type AccountLinkSectionProps,
} from "./molecules/account-link-section";
export { DisplayNameDialog } from "./molecules/display-name-dialog";
export {
  GuestNameForm,
  type GuestNameFormProps,
} from "./molecules/guest-name-form";
export {
  GuestNameFormView,
  type GuestNameFormViewProps,
} from "./molecules/guest-name-form-view";
export { LoginCard } from "./molecules/login-card";
