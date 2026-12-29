// AI のセッションに何トークン入っているかを、この PC に残っている Claude Code の会話の記録から数える。
// 週 1 回の見直しで、直近の期間とその前の期間を並べて見るための道具。CI の検査や柵には使わない。
// 使い方: npm run context:usage -- [--days 7] [--json]
//
// - 「実測」は API が返した usage（input + cache_creation + cache_read）。「見積もり」は文字数からの換算。
// - 会話の本文・コマンド・環境変数は出力しない。出すのは種類・件数・トークン数と、リポジトリのファイル名だけ。
import { spawnSync } from "node:child_process";
import {
  createReadStream,
  existsSync,
  globSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

/**
 * 文字数からの見積もり。Opus 5.6 で 18 個の文章を実測して合わせた係数（2026-12-29。多くは誤差 5% 以内、
 * 記号の多い「道具の名前の一覧」は 3 割ほど少なく出る）。実測の合計との差が開いたら測り直す。
 */
export function estimateTokens(text: string): number {
  let wide = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127) wide++;
  return Math.round((text.length - wide) * 0.344 + wide * 1.157);
}

/** 都度読まれる物の種類。リポジトリの中のパスで決め、当てはまらなければ undefined。 */
export function readCategory(path: string): string | undefined {
  if (/(?:^|\/)AGENTS\.md$/.test(path)) return "AGENTS.md（読み直し）";
  const skill = path.match(/(?:\.agents|\.claude)\/skills\/([^/]+)\//)?.[1];
  if (skill) return `skill: ${skill}`;
  if (/docs\/adr\/README\.md$/.test(path)) return "ADR の README（探し方）";
  if (/docs\/adr\/index\.md$/.test(path)) return "ADR の一覧";
  if (/docs\/adr\/(?:template|writing)\.md$/.test(path)) return "ADR の書き方";
  if (/docs\/adr\/\d{4}-/.test(path)) return "ADR 本文";
  const loop = path.match(/docs\/loop\/((?:prompts\/)?[\w-]+\.md)$/)?.[1];
  if (loop) return `docs/loop/${loop}`;
  if (/(?:^|\/)DESIGN\.md$/.test(path)) return "DESIGN.md";
  if (/docs\/glossary\.md$/.test(path)) return "用語集";
  const development = path.match(/docs\/development\/[\w-]+\.md$/)?.[0];
  if (development) return development;
  const folder = path.match(/docs\/(team|product|operations)\/.+\.md$/)?.[1];
  if (folder) return `docs/${folder}`;
  if (/docs\/.+\.md$/.test(path)) return "そのほかの docs";
  return undefined;
}

/** 文書の行（前後の空白を除く）から、その文書の種類を引く表。 */
export type DocumentLines = ReadonlyMap<string, string>;

// 短い行（表の罫線・見出し記号・「```」など）はコードやログにも出るので照らさない
const MIN_LINE = 12;
// 1 つの出力に 1〜2 行だけ同じ行があっても、文書を読んだとはみなさない（PR の本文の決まり文句など）
const MIN_TOKENS = 50;

/** 文書の行を表に足す。同じ行が 2 つの文書にあれば、先に足した方の種類にする。 */
export function addDocument(
  lines: Map<string, string>,
  path: string,
  text: string,
): void {
  const category = readCategory(path);
  if (!category) return;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.length >= MIN_LINE && !lines.has(line)) lines.set(line, category);
  }
}

/**
 * 道具の出力に入っていた文書の量を、種類ごとに返す。1 つのコマンドがコードやテストの結果も一緒に出すことが多いので、
 * コマンドの文字列ではなく、出力の行を文書の行と照らして数える。
 */
export function documentsInOutput(
  output: string,
  lines: DocumentLines,
): Record<string, number> {
  const found: Record<string, string> = {};
  for (const raw of output.split("\n")) {
    // Read の「12<tab>」と、rg の「path:12:」「12:」を外す
    const line = raw.replace(/^(?:[\w./-]+[:-])?\s*\d+[\t:-]/, "").trim();
    const category = lines.get(line) ?? lines.get(raw.trim());
    if (category) found[category] = `${found[category] ?? ""}${line}\n`;
  }
  return Object.fromEntries(
    Object.entries(found)
      .map(([category, text]) => [category, estimateTokens(text)] as const)
      .filter(([, tokens]) => tokens >= MIN_TOKENS),
  );
}

type Block = {
  type?: string;
  id?: string;
  input?: { skill?: string };
  content?: unknown;
};

/** 会話の記録（JSONL）の 1 行のうち、使う所だけ。 */
export type Row = {
  type?: string;
  timestamp?: string;
  sourceToolUseID?: string;
  rendered?: unknown;
  attachment?: { type?: string; files?: { type?: string; content?: string }[] };
  shape?: { system?: unknown; tools?: { name?: string }[] };
  message?: {
    content?: unknown;
    usage?: {
      input_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
};

const KINDS = ["ループ", "人が見る会話", "サブエージェント"] as const;

export type Session = {
  startedAt: number;
  kind: (typeof KINDS)[number];
  /** 最初の 1 回の実測 */
  first: number;
  /** 最初の 1 回の内訳（見積もり） */
  parts: Record<string, number>;
  reads: { category: string; tokens: number }[];
};

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textOf).join("\n");
  if (value && typeof value === "object") {
    const block = value as { text?: unknown; content?: unknown };
    return textOf(block.text ?? block.content ?? "");
  }
  return "";
}

const PARTS: Record<string, string> = {
  skill_listing: "skill の一覧",
  deferred_tools_delta: "MCP などの道具の名前",
  mcp_instructions_delta: "MCP サーバーの説明",
  agent_listing_delta: "サブエージェントの一覧",
};

const FILES: Record<string, string> = {
  Project: "リポジトリの指示書（AGENTS.md）",
  User: "~/.claude/rules",
  AutoMem: "メモリの索引",
};

/** 1 本の会話を数える。API の応答が 1 つも無ければ undefined。 */
export function analyzeSession(
  rows: Iterable<Row>,
  kind: Session["kind"],
  documents: DocumentLines = new Map(),
): Session | undefined {
  const session: Session = {
    startedAt: 0,
    kind,
    first: 0,
    parts: {},
    reads: [],
  };
  const skills = new Map<string, string>();

  const addPart = (name: string, text: string) => {
    if (!text) return;
    session.parts[name] = (session.parts[name] ?? 0) + estimateTokens(text);
  };

  for (const row of rows) {
    if (!session.startedAt && row.timestamp) {
      session.startedAt = Date.parse(row.timestamp);
    }
    if (!session.first) addStartup(row, addPart);
    const usage = row.message?.usage;
    if (row.type === "assistant" && usage && !session.first) {
      session.first =
        (usage.input_tokens ?? 0) +
        (usage.cache_creation_input_tokens ?? 0) +
        (usage.cache_read_input_tokens ?? 0);
    }

    // skill の本文は、道具の結果ではなく、その次の行で入る
    const skill = skills.get(row.sourceToolUseID ?? "");
    if (row.type === "user" && skill) {
      session.reads.push({
        category: `skill: ${skill}`,
        tokens: estimateTokens(textOf(row.message?.content)),
      });
      continue;
    }
    const content = row.message?.content;
    for (const block of Array.isArray(content) ? (content as Block[]) : []) {
      if (block.type === "tool_use" && block.id && block.input?.skill) {
        skills.set(block.id, block.input.skill);
      } else if (block.type === "tool_result") {
        const found = documentsInOutput(textOf(block.content), documents);
        for (const [category, tokens] of Object.entries(found)) {
          session.reads.push({ category, tokens });
        }
      }
    }
  }
  return session.first ? session : undefined;
}

function addStartup(row: Row, add: (name: string, text: string) => void) {
  if (row.type === "attachment" && row.rendered) {
    const type = row.attachment?.type ?? "";
    if (type !== "instructions") {
      add(PARTS[type] ?? "環境・git の状態・日付など", textOf(row.rendered));
      return;
    }
    for (const file of row.attachment?.files ?? []) {
      add(FILES[file.type ?? ""] ?? "そのほかの指示書", file.content ?? "");
    }
  } else if (row.type === "user") {
    add("最初の頼み", textOf(row.message?.content));
  } else if (row.type === "api-request-shape" && row.shape) {
    add("Claude Code の指示", textOf(row.shape.system));
    for (const tool of row.shape.tools ?? []) {
      const mcp = tool.name?.startsWith("mcp__");
      add(mcp ? "MCP の道具" : "組み込みの道具", JSON.stringify(tool));
    }
  }
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2) return upper;
  return Math.round(((sorted[middle - 1] ?? 0) + upper) / 2);
}

/** 種類ごとに、読んだ会話の数・回数・1 回の中央値・合計を出す。合計の多い順。 */
export function summarizeReads(sessions: Session[]) {
  const groups = new Map<string, { by: Set<Session>; tokens: number[] }>();
  for (const session of sessions) {
    for (const { category, tokens } of session.reads) {
      const group = groups.get(category) ?? { by: new Set(), tokens: [] };
      group.by.add(session);
      group.tokens.push(tokens);
      groups.set(category, group);
    }
  }
  return [...groups]
    .map(([category, { by, tokens }]) => ({
      category,
      sessions: by.size,
      count: tokens.length,
      medianTokens: median(tokens),
      totalTokens: tokens.reduce((a, b) => a + b, 0),
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);
}

/** 起動の内訳。種類ごとの、会話 1 本あたりの中央値（その種類が無い会話は 0）。 */
export function summarizeStartup(sessions: Session[]) {
  const names = new Set(sessions.flatMap((s) => Object.keys(s.parts)));
  const parts = [...names]
    .map((name) => ({
      name,
      tokens: median(sessions.map((s) => s.parts[name] ?? 0)),
    }))
    .filter(({ tokens }) => tokens > 0)
    .sort((a, b) => b.tokens - a.tokens);
  return {
    sessions: sessions.length,
    measured: median(sessions.map((s) => s.first)),
    estimated: parts.reduce((sum, { tokens }) => sum + tokens, 0),
    parts,
  };
}

async function readRows(file: string): Promise<Row[]> {
  const rows: Row[] = [];
  for await (const line of createInterface({ input: createReadStream(file) })) {
    if (
      !/"type":"(?:attachment|user|assistant|api-request-shape)"/.test(line)
    ) {
      continue;
    }
    try {
      rows.push(JSON.parse(line) as Row);
    } catch {
      // 動いている会話の、書きかけの最後の行
    }
  }
  return rows;
}

const git = (args: string[], input?: string) =>
  spawnSync("git", args, { encoding: "utf8", input, maxBuffer: 1 << 28 })
    .stdout;

const commitBefore = (days: number) =>
  git(["rev-list", "-1", `--before=${days} days ago`, "HEAD"]).trim();

/** 今・期間の初め・その前の期間の初めの 3 つの版の文書の行。途中で書き換わった文書も拾うため。 */
function loadDocuments(days: number): DocumentLines {
  const lines = new Map<string, string>();
  for (const commit of ["HEAD", commitBefore(days), commitBefore(days * 2)]) {
    if (!commit) continue;
    const paths = git(["ls-tree", "-r", "--name-only", "-z", commit])
      .split("\0")
      .filter((path) => path.endsWith(".md") && readCategory(path));
    // 1 ファイルずつ git を起動しないよう、1 回でまとめて読む。中身の間に、パスだけの行をはさむ
    const mark = "context-usage-document:";
    const all = git(
      ["cat-file", `--batch=${mark}%(objectsize)`],
      paths.map((path) => `${commit}:${path}\n`).join(""),
    ).split(new RegExp(`^${mark}\\d+$`, "m"));
    paths.forEach((path, i) => {
      addDocument(lines, path, all[i + 1] ?? "");
    });
  }
  return lines;
}

async function loadSessions(
  since: number,
  documents: DocumentLines,
): Promise<Session[]> {
  const root = join(
    process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"),
    "projects",
  );
  const sessions: Session[] = [];
  for (const file of globSync("*idea-boost*/**/*.jsonl", { cwd: root })) {
    const path = join(root, file);
    if (statSync(path).mtimeMs < since) continue;
    const kind = file.includes("/subagents/")
      ? "サブエージェント"
      : /-auto-ib-/.test(file)
        ? "ループ"
        : "人が見る会話";
    const session = analyzeSession(await readRows(path), kind, documents);
    if (session && session.startedAt >= since) sessions.push(session);
  }
  return sessions;
}

const FIXED_FILES = [
  "AGENTS.md",
  "DESIGN.md",
  "docs/adr/README.md",
  "docs/adr/index.md",
  "docs/adr/writing.md",
  "docs/glossary.md",
  "docs/loop/README.md",
  "docs/loop/reference.md",
  "docs/loop/writing.md",
  "docs/loop/prompts/build.md",
  "docs/development/conventions.md",
  "docs/development/testing.md",
];

/** 指示書の大きさを、期間の初めの commit と比べる。 */
function fileSizes(days: number) {
  const base = commitBefore(days);
  const skills = globSync(".agents/skills/*/SKILL.md").sort();
  return [...FIXED_FILES, ...skills].filter(existsSync).map((file) => {
    const old = base ? git(["show", `${base}:${file}`]) : "";
    return {
      file,
      now: estimateTokens(readFileSync(file, "utf8")),
      before: old ? estimateTokens(old) : null,
    };
  });
}

const n = (value: number | null | undefined) =>
  value == null ? "—" : value.toLocaleString("en-US");

const table = (head: string[], rows: string[][]) =>
  [head, head.map((_, i) => (i ? "-:" : "-")), ...rows]
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");

async function main(args: string[]) {
  const given = args.indexOf("--days");
  const days = given < 0 ? 7 : Number(args[given + 1]);
  if (!(days > 0)) throw new Error("--days には正の数を渡してください");
  const now = Date.now();
  const span = days * 86_400_000;
  const all = await loadSessions(now - span * 2, loadDocuments(days));
  const recent = all.filter((s) => s.startedAt >= now - span);
  const previous = all.filter((s) => s.startedAt < now - span);
  const startup = KINDS.map((kind) => ({
    kind,
    recent: summarizeStartup(recent.filter((s) => s.kind === kind)),
    previous: summarizeStartup(previous.filter((s) => s.kind === kind)),
  }));
  const reads = {
    recent: summarizeReads(recent),
    previous: summarizeReads(previous),
  };
  const files = fileSizes(days);

  if (args.includes("--json")) {
    process.stdout.write(
      `${JSON.stringify({ days, startup, reads, files }, null, 2)}\n`,
    );
    return;
  }

  const day = (time: number) => new Date(time).toLocaleDateString("sv-SE");
  const out = [
    `# セッションに入る量（${day(now - span)} 〜 ${day(now)}。「前」はその前の ${days} 日）`,
  ];
  for (const { kind, recent: a, previous: b } of startup) {
    if (!a.sessions) continue;
    const old = new Map(b.parts.map(({ name, tokens }) => [name, tokens]));
    const before = (tokens: number) => n(b.sessions ? tokens : null);
    out.push(
      `## 起動時：${kind}（${a.sessions} 本、前 ${b.sessions} 本。中央値）`,
      table(
        ["種類", "トークン", "前"],
        [
          ["**実測の合計**", `**${n(a.measured)}**`, before(b.measured)],
          ["見積もりの合計", n(a.estimated), before(b.estimated)],
          ...a.parts.map(({ name, tokens }) => [
            name,
            n(tokens),
            before(old.get(name) ?? 0),
          ]),
        ],
      ),
    );
  }
  const old = new Map(reads.previous.map((r) => [r.category, r.totalTokens]));
  out.push(
    `## 都度読まれた物（${recent.length} 本、前 ${previous.length} 本。見積もり）`,
    table(
      ["種類", "会話", "回数", "1 回の中央値", "合計", "前の合計"],
      reads.recent.map((r) => [
        r.category,
        `${r.sessions}（${Math.round((r.sessions / recent.length) * 100)}%）`,
        n(r.count),
        n(r.medianTokens),
        n(r.totalTokens),
        n(old.get(r.category)),
      ]),
    ),
    `## 指示書の大きさ（全文の見積もり。「前」は ${days} 日前の commit）`,
    table(
      ["ファイル", "今", "前"],
      files.map((f) => [f.file, n(f.now), n(f.before)]),
    ),
  );
  process.stdout.write(`${out.join("\n\n")}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  await main(process.argv.slice(2));
}
