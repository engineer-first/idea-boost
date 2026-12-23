import type { ComponentProps } from "react";

// 画像は HTML の中に埋め込む。名前を組み立てて読む所（mood-a など）のために、landing の画像は一覧から引く。
const files = import.meta.glob<string>("../../../../public/landing/*.webp", {
  eager: true,
  query: "?inline",
  import: "default",
});
const byPath = new Map(
  Object.entries(files).map(([path, data]) => [
    path.slice(path.indexOf("/landing/")),
    data,
  ]),
);

export default function Image({
  unoptimized: _unoptimized,
  priority: _priority,
  src,
  ...props
}: ComponentProps<"img"> & { unoptimized?: boolean; priority?: boolean }) {
  // biome-ignore lint/performance/noImgElement: 見本の 1 枚では next/image を使えない。
  return <img alt="" {...props} src={byPath.get(String(src ?? "")) ?? src} />;
}
