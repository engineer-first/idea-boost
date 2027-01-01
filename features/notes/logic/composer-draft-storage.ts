import { z } from "zod";

// 付箋を書く欄の、まだ付箋になっていない文。タブの中（sessionStorage）だけに残す。
const ComposerDraftSchema = z.object({
  // 課題の書きかけを、問いやアイデアの欄に出さない。
  phase: z.number(),
  text: z.string(),
  // 送ったが、付箋になったとまだ分からない文。
  sending: z.array(z.string()),
});
type ComposerDraft = z.infer<typeof ComposerDraftSchema>;

/** 欄に戻す文。付箋になっていた文は除く。違うフェーズの分・読めない記録は消して空にする。 */
export function takeComposerDraft(
  key: string,
  phase: number,
  savedContents: readonly string[],
): string {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return "";
    sessionStorage.removeItem(key);
    const parsed = ComposerDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.phase !== phase) return "";
    const saved = new Set(savedContents.map((content) => content.trim()));
    return [
      ...parsed.data.sending.filter((content) => !saved.has(content.trim())),
      parsed.data.text,
    ]
      .filter((content) => content !== "")
      .join("\n");
  } catch {
    return "";
  }
}

export function persistComposerDraft(key: string, draft: ComposerDraft): void {
  try {
    if (draft.text === "" && draft.sending.length === 0)
      sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    /* 保存できない環境でも、書くことは止めない。 */
  }
}
