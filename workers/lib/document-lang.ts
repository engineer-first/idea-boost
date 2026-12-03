// 公開ページの <html lang> を URL の言語に揃えるため、アプリの Worker が Next.js へ
// 文書の言語をヘッダーで渡す。利用者が送ってきた同名のヘッダーは捨てる。
import {
  DOCUMENT_LANG_HEADER,
  documentLangForPath,
} from "../../contracts/document-lang";

/** GET・HEAD のリクエストに、パスから決まる文書の言語を付ける。ほかはそのまま返す。 */
export function withDocumentLang(request: Request): Request {
  if (request.method !== "GET" && request.method !== "HEAD") return request;
  const headers = new Headers(request.headers);
  headers.delete(DOCUMENT_LANG_HEADER);
  const lang = documentLangForPath(new URL(request.url).pathname);
  if (lang) headers.set(DOCUMENT_LANG_HEADER, lang);
  return new Request(request, { headers });
}
