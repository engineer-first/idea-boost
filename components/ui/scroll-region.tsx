import type { ComponentPropsWithRef } from "react";

type RegionName =
  | { "aria-label": string; "aria-labelledby"?: never }
  | { "aria-labelledby": string; "aria-label"?: never };

type ScrollRegionProps = RegionName &
  (
    | ({ as: "main" } & Omit<ComponentPropsWithRef<"main">, "tabIndex">)
    | ({ as?: "section" } & Omit<ComponentPropsWithRef<"section">, "tabIndex">)
  );

/**
 * 中身があふれてスクロールする領域。中に押せる部品が無いと Tab で入れず、
 * キーボードだけではスクロールできない（Safari は入力欄にしか止まらない）ため、
 * 領域自体を Tab で選べるようにする。Tab で止まる領域には読み上げる名前を必ず付ける。
 */
export function ScrollRegion({
  as: Tag = "section",
  ...props
}: ScrollRegionProps) {
  return <Tag tabIndex={0} {...props} />;
}
