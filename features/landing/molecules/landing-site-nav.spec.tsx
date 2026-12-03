// ideaboost.dev から運営チームの記事・動画へたどれるようにする（公開ページのフッター）。
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { AppLocale } from "@/lib/i18n/locale";
import { LandingSiteNav } from "./landing-site-nav";

afterEach(cleanup);

const CHANNELS = [
  ["note", "https://note.com/giri_gakusei"],
  ["Qiita", "https://qiita.com/girigakusei"],
  ["Zenn", "https://zenn.dev/girigakusei"],
  ["YouTube", "https://www.youtube.com/@girigakusei"],
  ["GitHub", "https://github.com/engineer-first/idea-boost"],
] as const;

it.each<[AppLocale, string]>([
  ["ja", "運営チームの発信"],
  ["en", "From the team"],
])(
  "%s のフッターに運営チームの発信先を、新しいタブで nofollow を付けずに並べる",
  (locale, label) => {
    render(<LandingSiteNav locale={locale} />);
    const nav = screen.getByRole("navigation", { name: label });
    for (const [name, href] of CHANNELS) {
      const link = within(nav).getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")?.split(" ")).toContain("noopener");
      expect(link.getAttribute("rel")).not.toContain("nofollow");
    }
  },
);
