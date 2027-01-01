/**
 * AI の席の呼び名。席は持ち主も名前も配らないので、2 つ以上あるときだけ、一覧に並ぶ順
 * （入った順）の番号を添えて見分ける。
 */
export function aiSeatLabel(
  name: string,
  { index, count }: { index: number; count: number },
): string {
  return count > 1 ? `${name} ${index + 1}` : name;
}
