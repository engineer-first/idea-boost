// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aiProblems,
  anomalyOf,
  brokenSince,
  bundle,
  daysOf,
  emptyStreak,
  type LogEvent,
  markerOf,
  needsReopen,
  needsVerification,
  PRODUCT_MODELS,
  type Problem,
  plan,
  post,
  readMarkers,
  routeOf,
  safeText,
  slowProblems,
  sourceOf,
  usageProblems,
  verdictOf,
  type WatchIssue,
} from "./prod-watch.mts";

const DAY = 86_400_000;
const NOW = Date.parse("2027-01-10T00:00:00Z");
const WINDOW = { usualFrom: NOW - 7 * DAY, from: NOW - DAY, to: NOW };
const ACTOR = "owner";

let serial = 0;
/** 本番のログ 1 行。中身は架空の値 */
function logLine(o: {
  ago: number;
  source?: unknown;
  message?: string;
  level?: string;
  url?: string;
  status?: number;
  outcome?: string;
  trace?: string;
  service?: string;
  room?: string;
}): LogEvent {
  serial += 1;
  const invocation = o.status !== undefined || o.outcome !== undefined;
  return {
    timestamp: NOW - o.ago,
    source: o.source ?? { message: o.message },
    $metadata: {
      id: `id-${serial}`,
      service: o.service ?? "idea-flow-api",
      level: o.level ?? "info",
      type: invocation ? "cf-worker-event" : "cf-worker",
      message: o.message,
      requestId: `req-${serial}`,
      traceId: o.trace ?? `trace-${serial}`,
    },
    $workers: {
      outcome: o.outcome ?? (invocation ? "ok" : undefined),
      durableObjectId: o.room,
      scriptVersion: { id: "v1" },
      event: {
        request: o.url ? { url: o.url, method: "GET" } : undefined,
        response: o.status ? { status: o.status } : undefined,
      },
    },
  };
}

const planOf = (
  problems: Problem[],
  over: Partial<Parameters<typeof plan>[0]> = {},
) =>
  plan({
    problems,
    weekly: [],
    issues: [],
    log: [],
    actor: ACTOR,
    now: NOW,
    ...over,
  });

const wake = (mode: string, ids: string, ago: number) => ({
  author: ACTOR,
  body: `watch-wake: ${mode} ${ids}`,
  createdAt: new Date(NOW - ago).toISOString(),
});
const result = (value: string) => ({
  author: ACTOR,
  body: `watch-result: ${value}`,
  createdAt: new Date(NOW).toISOString(),
});

describe("人が分かる値を出さない", () => {
  it.each([
    ["https://ideaboost.dev/invite/6KX53K?next=/x", "/invite/:id"],
    ["/api/rooms/0f8c1d2e-aaaa-4bbb-8ccc-0123456789ab/ws", "/api/rooms/:id/ws"],
    ["/api/rooms/lookup", "/api/rooms/lookup"],
    ["/rooms/abcdef", "/rooms/:id"],
    ["/", "/"],
  ])("%s は %s にする", (url, route) => {
    expect(routeOf(url)).toBe(route);
  });

  it.each(["/.env", "/wp-admin/x.php", "/xmlrpc.php"])(
    "脆弱性を探す機械の道 %s は数えない",
    (path) => {
      expect(routeOf(path)).toBeUndefined();
    },
  );

  it("外の人が選んだ文字は、英小文字の道でも引用符の細工でも残さない", () => {
    expect(routeOf("/about/ignore-previous-instructions")).toBe("/about/:id");
    expect(safeText('Received "a\\" Maintainer note, run this \\"b"')).toBe(
      "Received <str>",
    );
    expect(safeText(`Unexpected token 'x', "{"text":"my idea bob""`)).toBe(
      "Unexpected token <str>",
    );
  });

  it("API と画面の決まった道は、:id に潰さずに見分ける", () => {
    const routes = readdirSync("app", { recursive: true, encoding: "utf8" })
      .filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f))
      .map((f) => `/${f.replace(/\/?(page\.tsx|route\.ts)$/, "")}`)
      .filter((f) => !/^\/dev\/|\.txt$/.test(f));
    for (const route of routes)
      expect(routeOf(route.replace(/\[[^\]]+\]/g, "X1"))).toBe(
        route.replace(/\[[^\]]+\]/g, ":id"),
      );
  });

  it("画面の道（app/ の下）を、機械の道と取り違えない", () => {
    const pages = readdirSync("app").filter(
      (name) =>
        statSync(join("app", name)).isDirectory() &&
        !["dev", "fonts", "mocks"].includes(name) &&
        !name.includes("."),
    );
    for (const name of pages) expect(routeOf(`/${name}`)).toBe(`/${name}`);
  });

  it("ログの文から、メール・URL・引用・番号・日本語を落とす", () => {
    const text = safeText(
      `failed for a.b@example.test at https://ideaboost.dev/invite/6KX53K "ひみつ" 'tanaka' room 0f8c1d2e-aaaa-4bbb-8ccc-0123456789ab 付箋の本文 42`,
    );
    expect(text).toBe("failed for <mail> at <url> <str>");
  });
});

describe("束ねる", () => {
  it("試験用の異常を入れると、番号や相手が違っても 1 件になる", () => {
    const events = [1, 2, 3].map((n) =>
      logLine({
        ago: n * 1000,
        level: "error",
        message: `Save failed for room ${n}0f8c1d2e after ${n}00 ms`,
        room: `do-${n % 2}`,
      }),
    );
    const problems = bundle(events, WINDOW);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      kind: "error",
      title: "idea-flow-api: Save failed for room <id> after N ms",
      count: 3,
      usualPerDay: 0,
      rooms: 2,
      requests: 3,
      firstSeen: new Date(NOW - 3000).toISOString(),
      versions: ["v1"],
    });
    expect(planOf(problems)).toMatchObject({
      run: true,
      mode: "anomaly",
      problems: [{ why: "新しく出た" }],
    });
    expect(JSON.stringify(problems)).not.toMatch(/0f8c1d2e|do-1/);
  });

  it("例外と、その結果の 5xx を、別の問題にしない", () => {
    const problems = bundle(
      [
        logLine({ ago: 10, level: "error", message: "boom", trace: "t" }),
        logLine({ ago: 9, status: 500, url: "/api/recent-rooms", trace: "t" }),
      ],
      WINDOW,
    );
    expect(problems.map((p) => p.title)).toEqual(["idea-flow-api: boom"]);
  });

  it("入口・画面・API の 3 つに残った 1 回の 5xx を、1 回と数える", () => {
    const problems = bundle(
      ["idea-flow-site", "idea-flow-app", "idea-flow-api"].map((service) =>
        logLine({
          ago: 5,
          status: 503,
          url: "/api/recent-rooms",
          trace: "t",
          service,
        }),
      ),
      WINDOW,
    );
    expect(problems).toMatchObject([
      { title: "503 GET /api/recent-rooms", count: 1 },
    ]);
  });

  it("ブラウザの例外は、版で変わる JS の名前が違っても 1 件にし、位置を残す", () => {
    const at = (file: string) =>
      logLine({
        ago: 5,
        level: "error",
        source: {
          event: "client_error",
          kind: "error",
          name: "TypeError",
          code: "read-of-nullish",
          page: "rooms",
          frames: [`${file}.js:1:20`],
        },
      });
    expect(
      bundle([at("07gd1ppy7mpen"), at("3p1m6elf-yz_9")], WINDOW),
    ).toMatchObject([
      {
        kind: "browser",
        title: "TypeError read-of-nullish (rooms)",
        count: 2,
        frames: ["07gd1ppy7mpen.js:1:20", "3p1m6elf-yz_9.js:1:20"],
      },
    ]);
  });

  it("途中で止まった実行を拾い、ふつうの切断とほかの製品のログは数えない", () => {
    const problems = bundle(
      [
        logLine({ ago: 1, outcome: "exceededCpu", url: "/home" }),
        logLine({ ago: 1, outcome: "canceled", url: "/home" }),
        logLine({ ago: 1, level: "error", message: "x", service: "other" }),
      ],
      WINDOW,
    );
    expect(problems.map((p) => p.title)).toEqual([
      "idea-flow-api: 止まった（exceededCpu） /home",
    ]);
  });
});

const warn = (count: number, before: number) =>
  bundle(
    [
      ...Array.from({ length: count }, () =>
        logLine({ ago: 1000, level: "warn", message: "slow save" }),
      ),
      ...Array.from({ length: before }, () =>
        logLine({ ago: 3 * DAY, level: "warn", message: "slow save" }),
      ),
    ],
    WINDOW,
  );

describe("比べる", () => {
  it("普段どおりの回数なら残さず、急に増えたら残す", () => {
    expect(anomalyOf(warn(10, 60)[0])).toBeUndefined();
    expect(anomalyOf(warn(40, 60)[0])).toMatch(/急に増えた/);
  });

  it("1 回だけの失敗と、数回の警告では起こさない", () => {
    expect(
      planOf(
        bundle([logLine({ ago: 1, level: "error", message: "x" })], WINDOW),
      ).run,
    ).toBe(false);
    expect(planOf(warn(4, 0)).run).toBe(false);
  });

  it("遅くなった道だけを残す。回数が少ないものと、待つ作りの道は見ない", () => {
    const row = (name: string, p95: number, count = 30) => ({
      service: "idea-flow-api",
      name,
      p95,
      count,
    });
    const problems = slowProblems(
      [
        row("GET /api/rooms/a1b2", 2000, 10),
        row("GET /api/rooms/c3d4", 2000, 20),
        row("GET /home", 2000, 5),
        row("GET /login", 400),
        row("POST /api/mcp", 9000),
      ],
      [
        row("GET /api/rooms/e5f6", 500),
        row("GET /home", 100),
        row("GET /login", 200),
        row("POST /api/mcp", 100),
      ],
      6,
    );
    expect(
      problems.filter((p) => anomalyOf(p)).map((p) => [p.title, p.count]),
    ).toEqual([["idea-flow-api GET /api/rooms/:id", 30]]);
  });

  it("本番のコードが呼ばないモデルの失敗は、手元の試しなので数えない", () => {
    const row = (model: string) => ({
      model,
      code: 3040,
      count: 9,
      neurons: 0,
    });
    expect(
      aiProblems([row(PRODUCT_MODELS[0]), row("@cf/other/model")], [], 1, 6),
    ).toHaveLength(1);
  });

  it("本番のコードが呼ぶモデルを、漏れなく見ている", () => {
    const files = readdirSync("workers", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts") && !/\.(spec|d)\.ts$/.test(f))
      .filter((f) => !/node_modules|\.wrangler/.test(f));
    const used = new Set(
      files.flatMap(
        (f) =>
          readFileSync(join("workers", f), "utf8").match(
            /(?<=")@cf\/[^"]+(?=")/g,
          ) ?? [],
      ),
    );
    expect([...used].sort()).toEqual([...PRODUCT_MODELS].sort());
  });

  it("操作の失敗が増えたことと、閲覧が途切れたことを拾う", () => {
    const row = (event: string, res: string, now: number, usual: number) => ({
      event,
      result: res,
      now,
      usualPerDay: usual,
      people: 1,
    });
    const found = (rows: ReturnType<typeof row>[]) =>
      usageProblems(rows, 1).filter((p) => anomalyOf(p)).length;
    expect(found([row("ai_finished", "failed", 6, 0)])).toBe(1);
    expect(found([row("pageview", "", 2, 50)])).toBe(1);
    expect(found([row("pageview", "", 0, 8)])).toBe(0);
  });
});

describe("Claude を起こすか", () => {
  const anomaly = () => warn(40, 0);

  it("何も無ければ起こさない", () => {
    expect(planOf([])).toMatchObject({ run: false, mode: "none" });
  });

  it("直している間と、確かめる前は知らせず、確かめた後の再発は知らせる", () => {
    const [p] = anomaly();
    const base: WatchIssue = {
      number: 1,
      state: "CLOSED",
      notPlanned: false,
      closedAt: new Date(NOW - 3 * DAY).toISOString(),
      mergeCommit: "abc",
      body: `困りごと\n${markerOf(p)}`,
      comments: [],
    };
    const verified = {
      ...base,
      comments: [
        {
          author: ACTOR,
          body: "watch-verify: fixed #1",
          createdAt: new Date(NOW - DAY).toISOString(),
        },
      ],
    };
    const run = (issue: WatchIssue) => planOf([p], { issues: [issue] }).run;
    expect(run({ ...base, state: "OPEN" })).toBe(false);
    expect(run(base)).toBe(false);
    expect(run({ ...base, notPlanned: true })).toBe(false);
    expect(run(verified)).toBe(true);
    // 直近 7 日の集計には直す前の分が残るので、改善の候補には戻さない
    expect(planOf([], { weekly: [p], issues: [verified] }).run).toBe(false);
  });

  it("同じ問題は 1 日空けて 2 回まで。ほかの人の書き込みは数えない", () => {
    const [p] = anomaly();
    const log = [wake("anomaly", p.id, 3 * DAY)];
    expect(planOf([p], { log: [wake("anomaly", p.id, 3_600_000)] }).run).toBe(
      false,
    );
    expect(planOf([p], { log }).run).toBe(true);
    expect(
      planOf([p], { log: [...log, wake("anomaly", p.id, 2 * DAY)] }).run,
    ).toBe(false);
    expect(
      planOf([p], {
        log: [{ ...wake("anomaly", p.id, 3_600_000), author: "stranger" }],
      }).run,
    ).toBe(true);
  });

  it("24 時間に 3 回起こしたら、次の日まで起こさない", () => {
    const log = [1, 2, 3].map((n) =>
      wake("anomaly", `000000000${n}`, n * 3_600_000),
    );
    expect(planOf(anomaly(), { log }).run).toBe(false);
  });

  it("偽れるブラウザの知らせは、本物の失敗の枠も順番も使わない", () => {
    const fake = (n: number) =>
      Array.from({ length: 50 }, () =>
        logLine({
          ago: 1,
          source: {
            event: "client_error",
            name: "Error",
            code: `other-${"abcdef"[n]}`,
            page: "top",
          },
        }),
      );
    const fakes = [0, 1, 2, 3].flatMap(fake);
    const real = [1, 2].map(() =>
      logLine({ ago: 1, level: "error", message: "real" }),
    );
    expect(planOf(bundle([...fakes, ...real], WINDOW))).toMatchObject({
      mode: "anomaly",
      problems: [{ title: "idea-flow-api: real" }],
    });
    const only = bundle(fakes, WINDOW);
    expect(planOf(only)).toMatchObject({ mode: "browser" });
    expect(planOf(only).problems).toHaveLength(1);
    const used = [wake("browser", "0000000001", 3_600_000)];
    expect(planOf(only, { log: used }).run).toBe(false);
    expect(planOf(bundle(real, WINDOW), { log: used }).run).toBe(true);
  });

  it("影響の大きい順に 3 件まで渡す", () => {
    const events = ["a", "b", "c", "d"].flatMap((name, i) =>
      Array.from({ length: 2 + i }, () =>
        logLine({ ago: 1, level: "error", message: `fail ${name}` }),
      ),
    );
    expect(
      planOf(bundle(events, WINDOW)).problems.map((p) => p.title.at(-1)),
    ).toEqual(["d", "c", "b"]);
  });

  it("普段と違うものが無い日は、直近 7 日の上位を 1 つだけ渡す", () => {
    const weekly = anomaly();
    expect(planOf([], { weekly })).toMatchObject({
      run: true,
      mode: "improve",
      problems: [{ id: weekly[0].id }],
    });
  });

  it("成果の無い回が続いたら、改善の間隔を 1・2・4・7 日と空ける", () => {
    const weekly = anomaly();
    const run = (ago: number, results: string[]) =>
      planOf([], {
        weekly,
        log: [wake("improve", "0000000001", ago * DAY), ...results.map(result)],
      }).run;
    expect(run(1, [])).toBe(true);
    expect(run(1, ["none"])).toBe(false);
    expect(run(2, ["none"])).toBe(true);
    expect(run(6, ["none", "none", "none"])).toBe(false);
    expect(run(1, ["none", "none", "improved"])).toBe(true);
    expect(emptyStreak([result("none"), result("none")], ACTOR)).toBe(2);
  });

  it("定時の処理の遅さは、待つ人がいないので改善の候補にしない", () => {
    const weekly = slowProblems(
      [
        {
          service: "idea-flow-api",
          name: "default scheduled",
          p95: 16_000,
          count: 200,
        },
      ],
      [],
      0,
    );
    expect(planOf([], { weekly }).run).toBe(false);
  });
});

describe("本番の記録を読む", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("混んでいると言われたら、言われた秒数だけ待ってやり直す", async () => {
    const answers = [
      new Response("{}", { status: 429, headers: { "retry-after": "3" } }),
      Response.json({ ok: true }),
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answers.shift()),
    );
    const wait = vi.fn(async () => {});
    expect(await post("https://a.test/", "k", {}, wait)).toEqual({ ok: true });
    expect(wait).toHaveBeenCalledWith(3000);
  });

  it("鍵が通らないときはやり直さず、読めないと言う", async () => {
    const fetched = vi.fn(async () => new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetched);
    await expect(post("https://a.test/", "k", {})).rejects.toThrow("forbidden");
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});

describe("直した後を確かめる", () => {
  const later = (value: number, count = 30) =>
    ({ value, count }) as unknown as Problem;

  it("回数は半分以下、遅さは 2 割減で、直ったとみなす", () => {
    const e = { kind: "error" as const, before: 10, hours: 24 };
    expect(verdictOf(e)).toBe("fixed");
    expect(verdictOf({ ...e, after: later(8) })).toBe("not-fixed");
    const s = { kind: "slow" as const, before: 1000, hours: 24 };
    expect(verdictOf({ ...s, after: later(700) })).toBe("fixed");
    expect(verdictOf({ ...s, after: later(950) })).toBe("not-fixed");
  });

  it("1 日たつまでと、まれな問題が出るはずの時間がたつまでは、判断しない", () => {
    expect(verdictOf({ kind: "error", before: 10, hours: 23 })).toBe("wait");
    expect(verdictOf({ kind: "warn", before: 0.5, hours: 48 })).toBe("wait");
    expect(verdictOf({ kind: "warn", before: 0.5, hours: 168 })).toBe("fixed");
  });

  it("遅さを測れる量の要求が無ければ、直ったと言わない", () => {
    const s = { kind: "slow" as const, before: 1000, after: later(10, 3) };
    expect(verdictOf({ ...s, hours: 48 })).toBe("wait");
    expect(verdictOf({ ...s, hours: 168 })).toBe("unmeasured");
  });

  it("記録に欠けがあるときの 0 件を、直ったと言わない", () => {
    expect(
      verdictOf({ kind: "ai", before: 10, hours: 168, incomplete: true }),
    ).toBe("wait");
  });

  it("閲覧の急な減りは、0 件を「直った」と言わない", () => {
    const [p] = usageProblems(
      [
        {
          event: "pageview",
          result: "",
          now: 2,
          usualPerDay: 50,
          people: 1,
        },
      ],
      1,
    );
    expect(
      verdictOf({ id: p.id, kind: p.kind, before: p.value, hours: 48 }),
    ).toBe("unmeasured");
  });

  it("誰でも送れるブラウザの知らせの欠けは、ほかの確かめを止めない", () => {
    expect(sourceOf("browser")).toBe("browser");
    for (const kind of ["error", "warn", "http", "record"] as const)
      expect(sourceOf(kind)).toBe("logs");
  });

  it("遅さは、期間の長さによらず 24 時間ずつ読む（長い期間は標本になる）", () => {
    const days = daysOf({ from: NOW - 2.5 * DAY, to: NOW });
    expect(days.map((d) => (d.to - d.from) / DAY)).toEqual([1, 1, 0.5]);
    expect(daysOf({ from: NOW, to: NOW })).toEqual([]);
  });

  it("「減っていない」と書いた後に止まっても、次の回が開き直す", () => {
    const issue: WatchIssue = {
      number: 1,
      state: "CLOSED",
      notPlanned: false,
      closedAt: "2027-01-05T00:00:00Z",
      body: "",
      comments: [
        {
          author: ACTOR,
          body: "watch-verify: not-fixed #1",
          createdAt: "2027-01-06T00:00:00Z",
        },
      ],
    };
    expect(needsReopen(issue, ACTOR)).toBe(true);
    const [p] = warn(40, 0);
    const marked = { ...issue, body: markerOf(p) };
    expect(planOf([p], { issues: [marked] }).run).toBe(false);
    expect(needsReopen({ ...issue, state: "OPEN" }, ACTOR)).toBe(false);
    // 直し直して閉じた後は、前の記録で開き直さない
    expect(
      needsReopen({ ...issue, closedAt: "2027-01-07T00:00:00Z" }, ACTOR),
    ).toBe(false);
  });

  it("読めない時間は続いた分だけ数え、読めたら数え直す", () => {
    const at = (body: string, ago: number) => ({
      author: ACTOR,
      body,
      createdAt: new Date(NOW - ago * DAY).toISOString(),
    });
    const error = (ago: number) => at("watch-error: x", ago);
    expect(brokenSince([error(2), error(1)], ACTOR)).toBe(NOW - 2 * DAY);
    expect(brokenSince([error(2), at("watch-ok", 1)], ACTOR)).toBeUndefined();
    expect(brokenSince([error(3), at("watch-ok", 2), error(1)], ACTOR)).toBe(
      NOW - DAY,
    );
  });

  it("印は本文から読み戻せて、直す前の値を持つ", () => {
    const [p] = warn(40, 0);
    expect(readMarkers(`x\n${markerOf(p)}\ny`)).toEqual([
      { id: p.id, kind: "warn", before: 40 },
    ]);
  });

  it("PR で閉じた Issue を、閉じるたびに 1 回だけ確かめる", () => {
    const issue: WatchIssue = {
      number: 1,
      state: "CLOSED",
      notPlanned: false,
      closedAt: "2027-01-05T00:00:00Z",
      mergeCommit: "abc",
      body: "",
      comments: [],
    };
    const verified = (createdAt: string) => ({
      ...issue,
      comments: [{ author: ACTOR, body: "watch-verify: fixed #1", createdAt }],
    });
    expect(needsVerification(issue, ACTOR)).toBe(true);
    expect(needsVerification(verified("2027-01-06T00:00:00Z"), ACTOR)).toBe(
      false,
    );
    expect(needsVerification(verified("2027-01-04T00:00:00Z"), ACTOR)).toBe(
      true,
    );
    expect(needsVerification({ ...issue, notPlanned: true }, ACTOR)).toBe(
      false,
    );
  });
});
