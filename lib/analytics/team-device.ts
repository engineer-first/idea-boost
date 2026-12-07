import { startAnalytics } from "./start-analytics";

/** 運営チームの端末に付ける印。super property と person property の両方に同じ名前で付ける。 */
export const TEAM_PROPERTY = "is_team";

export type TeamDeviceResult = "saved" | "not-measured";

/**
 * この端末を運営チームの端末として覚える（外す）。
 * 以後のイベントには super property（posthog.register）で、
 * 過去のイベントも除けるよう person property（$set）でも印を付ける。
 * 計測しないビルドや、Do Not Track などで送らない端末では何もしない。
 */
export async function setTeamDevice(
  isTeam: boolean,
): Promise<TeamDeviceResult> {
  const posthog = await startAnalytics();
  if (!posthog?.is_capturing()) return "not-measured";
  if (isTeam) {
    posthog.register({ [TEAM_PROPERTY]: true });
  } else {
    posthog.unregister(TEAM_PROPERTY);
  }
  posthog.setPersonProperties({ [TEAM_PROPERTY]: isTeam });
  return "saved";
}
