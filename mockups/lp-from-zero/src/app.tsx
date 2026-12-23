import { NextIntlClientProvider } from "next-intl";
import { type MouseEvent, useEffect, useState } from "react";
import { LandingView } from "@/features/landing/molecules/landing-view";
import app from "@/messages/ja/app.json";
import landing from "@/messages/ja/landing.json";
import { VariantA } from "./a";
import { VariantB } from "./b";
import { VariantC } from "./c";
import s from "./compare.module.css";
import { VariantD } from "./d";
import { Overview } from "./overview";
import { entry } from "./shared";
import { VIEWS, type ViewId } from "./views";

const readHash = (): ViewId => {
  const id = window.location.hash.slice(1);
  return VIEWS.find(([key]) => key === id)?.[0] ?? "list";
};

export function App() {
  const [view, setView] = useState<ViewId>(readHash);
  const [marks, setMarks] = useState(true);
  const [toast, setToast] = useState(0);
  useEffect(() => {
    const onHash = () => setView(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(0), 1600);
    return () => clearTimeout(timer);
  }, [toast]);
  const open = (id: ViewId) => {
    setView(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch {
      // 置き場の枠の中では URL を変えられないことがある。表示は state だけで替わる。
    }
  };
  // 見本なので、リンクの行き先へは進まない。同じページの中の飛び先だけ動かす。
  const onLink = (event: MouseEvent) => {
    const link = (event.target as Element).closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") ?? "";
    event.preventDefault();
    if (href.startsWith("#"))
      document
        .getElementById(href.slice(1))
        ?.scrollIntoView({ behavior: "smooth" });
    else setToast(Date.now());
  };
  return (
    <NextIntlClientProvider locale="ja" messages={{ app, landing }}>
      <div
        className={s.root}
        data-marks={marks || undefined}
        onClickCapture={view === "list" ? undefined : onLink}
      >
        <div key={view} className={s.view}>
          {view === "list" ? <Overview onOpen={open} /> : null}
          {view === "now" ? (
            <LandingView locale="ja" isLoggedIn={false} entry={entry} />
          ) : null}
          {view === "1" ? <VariantA /> : null}
          {view === "2" ? <VariantB /> : null}
          {view === "3" ? <VariantC /> : null}
          {view === "4" ? <VariantD /> : null}
        </div>
        <nav className={s.bar} aria-label="見比べ">
          {VIEWS.map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => open(id)}
            >
              {name}
            </button>
          ))}
          <label>
            <input
              type="checkbox"
              checked={marks}
              onChange={(event) => setMarks(event.target.checked)}
            />
            「新しい」の印
          </label>
        </nav>
        {toast ? (
          <p className={s.toast} role="status">
            見本なので、行き先はつないでいません
          </p>
        ) : null}
      </div>
    </NextIntlClientProvider>
  );
}
