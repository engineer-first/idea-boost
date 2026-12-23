import type { ComponentProps } from "react";
export default function Link({
  prefetch: _p,
  replace: _r,
  scroll: _s,
  href,
  ...props
}: Omit<ComponentProps<"a">, "href"> & {
  href: unknown;
  prefetch?: unknown;
  replace?: unknown;
  scroll?: unknown;
}) {
  return <a href={String(href)} {...props} />;
}
