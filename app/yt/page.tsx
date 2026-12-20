// 動画（YouTube の紹介）から来た人の入口（/yt）。動画に貼る短い URL で、検索・sitemap・llms.txt には出さない。
// トップ（/）は見出しの A/B テスト中なので、動画の人が混ざらないよう別のページにする（docs/operations/analytics.md）。
import type { Metadata } from "next";
import { getLoginPath } from "@/features/auth";
import { VideoWelcomeView } from "@/features/landing";
import { DEMO_PATH } from "@/lib/analytics/demo-session";
import { getCurrentUser } from "@/lib/session/current-user";
import { SHARE_IMAGE } from "@/lib/share-image";

export const dynamic = "force-dynamic";

const title = "約30分で、案が1つに決まる | Idea Boost";
const description =
  "付箋に書いて、投票で1つに決め、企画書の下書きまで。無料で、ブラウザだけで使えます。";

export const metadata: Metadata = {
  title,
  description,
  robots: { index: false, follow: true },
  openGraph: {
    title,
    description,
    siteName: "Idea Boost",
    type: "website",
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [SHARE_IMAGE.url],
  },
};

export default async function VideoWelcomePage() {
  const isLoggedIn = Boolean(await getCurrentUser());
  return (
    <VideoWelcomeView
      startHref={isLoggedIn ? "/home" : getLoginPath("/home")}
      demoHref={isLoggedIn ? DEMO_PATH : getLoginPath(DEMO_PATH)}
    />
  );
}
