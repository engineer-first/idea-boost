// 見比べの 1 枚（HTML）を作る。本番のビルドとは関係しない。
// 本物の部品（features/**）をそのまま読み、Next.js の部品だけを stubs/ の簡単な物に差し替える。
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const stub = (name: string) => resolve(here, "src/stubs", name);

/** サーバーの処理は、押しても何もしない関数にする（見本から外へは何も送らない）。 */
const serverStubs: Plugin = {
  name: "server-stubs",
  enforce: "pre",
  load(id) {
    const file = id.split("?")[0];
    if (!/\.tsx?$/.test(file) || file.includes("node_modules")) return null;
    const code = readFileSync(file, "utf8");
    if (!/^\s*["']use server["']/.test(code)) return null;
    const names = [
      ...code.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g),
    ].map((match) => match[1]);
    return names
      .map((name) => `export const ${name} = async () => undefined;`)
      .join("\n");
  },
};

/** /landing/… や /room/… の画像を、HTML の中へ埋め込む。 */
const publicImages: Plugin = {
  name: "public-images",
  enforce: "pre",
  transform(code, id) {
    if (id.includes("node_modules") || !/\.(tsx?|css)/.test(id)) return null;
    const next = code.replace(
      /(["'(`])\/((?:landing|brand|reactions|room)\/[\w./-]+\.(?:webp|png|svg))/g,
      (all, open, path) => {
        try {
          const type = path.endsWith("webp")
            ? "webp"
            : path.endsWith("svg")
              ? "svg+xml"
              : "png";
          const data = readFileSync(resolve(root, "public", path)).toString(
            "base64",
          );
          return `${open}data:image/${type};base64,${data}`;
        } catch {
          return all;
        }
      },
    );
    return next === code ? null : { code: next, map: null };
  },
};

/** JS と CSS を HTML の中へ入れて 1 枚にする。 */
const singleFile: Plugin = {
  name: "single-file",
  enforce: "post",
  generateBundle(_options, bundle) {
    let js = "";
    let css = "";
    for (const [name, item] of Object.entries(bundle)) {
      if (item.type === "chunk") js += item.code;
      else if (name.endsWith(".css")) css += String(item.source);
      delete bundle[name];
    }
    const html = readFileSync(resolve(here, "template.html"), "utf8")
      .replace("/*CSS*/", () => css.replaceAll("</style", "<\\/style"))
      .replace("/*JS*/", () => js.replaceAll("</script", "<\\/script"));
    this.emitFile({ type: "asset", fileName: "index.html", source: html });
  },
};

export default defineConfig({
  root: here,
  publicDir: false,
  plugins: [serverStubs, publicImages, singleFile],
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env": "({})",
  },
  css: {
    postcss: {
      plugins: [
        (await import("@tailwindcss/postcss")).default({
          base: root,
          optimize: true,
        }),
      ],
    },
  },
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${root}/` },
      { find: /^next\/image$/, replacement: stub("image.tsx") },
      { find: /^next\/link$/, replacement: stub("link.tsx") },
      { find: /^next\/dynamic$/, replacement: stub("dynamic.tsx") },
      {
        find: /^next\/(navigation|headers|cache|server)$/,
        replacement: stub("next.ts"),
      },
      { find: /^next-intl\/server$/, replacement: stub("next.ts") },
      { find: /^@opennextjs\/cloudflare$/, replacement: stub("next.ts") },
    ],
  },
  build: {
    outDir: resolve(here, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    reportCompressedSize: false,
    modulePreload: false,
    rollupOptions: {
      onwarn: () => {},
      input: resolve(here, "src/main.tsx"),
      output: { format: "iife", inlineDynamicImports: true },
    },
  },
});
