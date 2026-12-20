// room-lifecycle feature（ルームの作成・参加フロー）の公開境界。
// Server Actions（createRoom / joinRoom）は
// この feature のコンテナだけが使う内部実装なので公開しない。
export { CreateDemoRoomSection } from "./containers/create-demo-room-section";
export { CreateRoomSection } from "./containers/create-room-section";
export { CreateSoloDemoSection } from "./containers/create-solo-demo-section";
export { InviteCodeDialog } from "./containers/invite-code-dialog";
export { JoinRoomSection } from "./containers/join-room-section";
export { MoveToOutcomeBoard } from "./containers/move-to-outcome-board";
export { OpenOutcomeBoard } from "./containers/open-outcome-board";
export { ParticipationSwitch } from "./containers/participation-switch";
export { RecentRoomsSection } from "./containers/recent-rooms-section";
export { ReturnRoomSection } from "./containers/return-room-section";
export { RoomAdmissionGate } from "./containers/room-admission-gate";
export { RoomOperationResume } from "./containers/room-operation-resume";
export { RoomReauthentication } from "./containers/room-reauthentication";
export { inviteMetadata } from "./logic/invite-metadata";
export { readParticipationRecovery } from "./logic/participation-recovery";
export { randomThemeStart } from "./logic/theme-examples";
export { GuestIdentityUnavailable } from "./molecules/guest-identity-unavailable";
export { OpeningBoardView } from "./molecules/opening-board-view";
export { CreateRoomSectionView } from "./templates/create-room-section-view";
export { InviteCodeDialogView } from "./templates/invite-code-dialog-view";
export { InviteLoadingView } from "./templates/invite-loading-view";
export { InviteStatusView } from "./templates/invite-status-view";
export { JoinRoomSectionView } from "./templates/join-room-section-view";
export { RecentRoomsSectionView } from "./templates/recent-rooms-section-view";
export { ReturnRoomSectionView } from "./templates/return-room-section-view";
