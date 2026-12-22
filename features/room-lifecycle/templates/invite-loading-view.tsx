import { StatusNotes } from "@/components/ui/status-notes";
import { StatusPage } from "@/components/ui/status-page";
import { inviteCopy } from "../logic/invite-copy";

export function InviteLoadingView() {
  return (
    <StatusPage
      busy
      art={<StatusNotes kind="waiting" />}
      heading={inviteCopy.loadingHeading}
    />
  );
}
