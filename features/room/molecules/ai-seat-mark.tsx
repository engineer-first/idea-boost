/** 自分の AI の席の印。付箋の AI の印（水色・右上の小さなひし形）と同じ形にそろえる。 */
export function AiSeatMark({
  size,
  className = "",
}: {
  size: 28 | 32;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="ai-seat-mark"
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-ai-seat bg-ai-seat-soft ring-2 ring-background ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="size-2 rotate-45 bg-ai-seat" />
    </span>
  );
}
