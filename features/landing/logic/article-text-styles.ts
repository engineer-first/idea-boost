/** 解説の一覧と本文で共用する文字と始めるボタンの形（DESIGN.md「Typography」）。 */
export const guideTitleClass =
  "text-balance text-[28px] font-bold leading-snug [word-break:auto-phrase] sm:text-[38px]";
/** 見出しのすぐ下で答えを言い切る導入文。箱に入れず、本文より少し大きい字で読ませる。 */
export const guideLeadClass =
  "text-[17px] leading-8 text-pretty sm:text-lg sm:leading-9";
export const guideHeadingClass =
  "scroll-mt-6 text-2xl font-bold leading-snug [word-break:auto-phrase] sm:text-[28px]";
export const guideTextClass = "text-[17px] leading-8 text-pretty";
export const guideStartTextClass =
  "mx-auto mt-4 max-w-[34em] text-balance text-base leading-8";
/** 読み終えた所の始めるボタン。上の帯の小さいボタンより大きく、1 か所だけに置く。 */
export const guideStartClass =
  "mt-8 inline-flex min-h-15 max-w-full items-center justify-center rounded-full bg-[var(--lp-accent)] px-12 py-3 text-center text-lg font-semibold text-[var(--lp-paper)] hover:bg-[var(--lp-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--lp-accent)]";
