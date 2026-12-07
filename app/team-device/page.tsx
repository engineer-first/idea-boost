import type { Metadata } from "next";
import { TeamDevice } from "./team-device";

// 運営チームのメンバーが自分のブラウザで 1 回だけ開く。どこからもリンクしない。
// /team-device で覚え、/team-device?off=1 で外す。
export const metadata: Metadata = {
  title: "チームの端末 | Idea Boost",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TeamDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ off?: string | string[] }>;
}) {
  const { off } = await searchParams;
  return <TeamDevice isTeam={off === undefined} />;
}
