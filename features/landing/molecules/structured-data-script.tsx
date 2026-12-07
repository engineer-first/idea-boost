import type { JSX } from "react";
import {
  type StructuredData,
  serializeStructuredData,
} from "../logic/landing-structured-data";

/**
 * 検索向けの構造化データ（JSON-LD）を埋め込む。自前の固定文言だけを、
 * `<` を逃がした JSON で置く（Next.js の JSON-LD ガイドの形）。
 */
export function StructuredDataScript({
  data,
}: {
  data: StructuredData;
}): JSX.Element {
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: 構造化データは実行しない JSON
      dangerouslySetInnerHTML={{ __html: serializeStructuredData(data) }}
    />
  );
}
