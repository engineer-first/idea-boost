"use client";

import { useEffect, useState } from "react";
import { setTeamDevice } from "@/lib/analytics/team-device";
import type { TeamDeviceStatus } from "./team-device-copy";
import { TeamDeviceView } from "./team-device-view";

/** 開いた時点で、この端末に運営チームの印を付ける（isTeam が false なら外す）。 */
export function TeamDevice({ isTeam }: { isTeam: boolean }) {
  const [status, setStatus] = useState<TeamDeviceStatus>("saving");
  useEffect(() => {
    let active = true;
    void setTeamDevice(isTeam).then((result) => {
      if (!active) return;
      setStatus(result === "saved" ? (isTeam ? "on" : "off") : result);
    });
    return () => {
      active = false;
    };
  }, [isTeam]);
  return <TeamDeviceView status={status} />;
}
