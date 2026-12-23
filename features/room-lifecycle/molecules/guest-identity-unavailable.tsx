import { Button } from "@/components/ui/button";
import { StatusPage } from "@/components/ui/status-page";
import {
  GUEST_IDENTITY_CHOICE_LABEL,
  GUEST_IDENTITY_CHOICE_MESSAGE,
  GUEST_IDENTITY_UNAVAILABLE_TITLE,
} from "../logic/guest-identity-message";

export type GuestIdentityUnavailableProps = { loginHref: string };

export function GuestIdentityUnavailable({
  loginHref,
}: GuestIdentityUnavailableProps) {
  return (
    <StatusPage
      heading={GUEST_IDENTITY_UNAVAILABLE_TITLE}
      description={GUEST_IDENTITY_CHOICE_MESSAGE}
    >
      <Button asChild>
        <a href={loginHref}>{GUEST_IDENTITY_CHOICE_LABEL}</a>
      </Button>
    </StatusPage>
  );
}
