/** Claude で新しい会話を、始める一文を入れて開く。 */
export function claudeStartUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}
