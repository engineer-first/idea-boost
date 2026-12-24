import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

// 公開ページのブラウザの JS に zod（圧縮後 32 KB）が入ると、初めて開いた人の表示が遅れる。
// 定数や型のつもりの import から何度も戻ってきたので、読み込みのつながりをたどって止める。
const root = process.cwd();
const molecules = join(root, "features/landing/molecules");

function resolveModule(from: string, name: string): string | null {
  const base = name.startsWith("@/")
    ? join(root, name.slice(2))
    : name.startsWith(".")
      ? resolve(dirname(from), name)
      : null;
  if (!base) return null;
  return (
    ["", ".ts", ".tsx", "/index.ts"]
      .map((suffix) => base + suffix)
      .find((file) => /\.tsx?$/.test(file) && existsSync(file)) ?? null
  );
}

/** 型だけの import と、必要なときに読む import() は数えない。Server Action の中身はブラウザに届かない。 */
function valueImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  if (source.startsWith('"use server"')) return [];
  return [
    ...source.matchAll(
      /^(?:import|export)\s+(?!type\b)([^;"]*?)\s*from\s+"([^"]+)"/gm,
    ),
  ]
    .filter(([, names]) => {
      const named = names.match(/^\{([\s\S]*)\}$/)?.[1];
      return !named
        ?.split(",")
        .filter((name) => name.trim())
        .every((name) => name.trim().startsWith("type "));
    })
    .map(([, , name]) => name);
}

function pathToZod(entry: string): string[] | null {
  const seen = new Set([entry]);
  const queue = [[entry]];
  for (let path = queue.shift(); path; path = queue.shift()) {
    const file = path[path.length - 1];
    for (const name of valueImports(file)) {
      if (name === "zod") return [...path, name];
      const next = resolveModule(file, name);
      if (!next || seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

const clientParts = readdirSync(molecules)
  .filter(
    (name) =>
      name.endsWith(".tsx") &&
      !/\.(spec|stories)\.tsx$/.test(name) &&
      // 場面が近づいてから読むルームの部品。最初の表示には入らない。
      name !== "landing-demos.tsx",
  )
  .map((name) => join(molecules, name))
  .filter((file) => readFileSync(file, "utf8").startsWith('"use client"'));

it.each([
  ...clientParts,
  join(root, "app/app-messages.tsx"),
  join(root, "app/error.tsx"),
  join(root, "instrumentation-client.ts"),
])("公開ページで読む %s は zod につながらない", (file) => {
  expect(pathToZod(file)).toBeNull();
});
