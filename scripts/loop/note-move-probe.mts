// 付箋の移動が「動かしたとおりに保存されたか」を、実ブラウザ2人・実RoomDOで数える計測。
// 速く振りながら離す入力（flick-release-*）では、範囲選択・投票シール・押下が操作どおりになったかも数える。
// 場面ごとの成功数と失敗の理由を JSON で出し、台帳の基準を下回った場面があれば exit 1 で終わる。
// 使い方と読み方は docs/loop/note-move-reliability.md。
// 検証専用サーバー（npm run dev:verify）へ向けて実行する。
//
//   AUTH_APP_TEST_URL=http://localhost:3000 npm run probe:note-move
//
// 環境変数: NOTE_MOVE_PROBE_LATENCY_MS（片道の遅延、既定 80）、
// NOTE_MOVE_PROBE_SCENARIOS（カンマ区切りで絞る）、NOTE_MOVE_PROBE_OUT（JSON の出力先）、
// NOTE_MOVE_PROBE_DEBUG（準備に失敗した場面の画面を保存するディレクトリ）、
// NOTE_MOVE_PROBE_VIDEO（操作の動画を保存するディレクトリ。PR に添える変更前後の資料用）。
// 終了コード: 0 基準どおり / 1 基準を下回った場面がある / 2 使い方の誤り /
// 3 計測できなかった（数えられなかった場面がある、計測が動かなかった、下限と違う遅延で測った）。
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import {
  compareWithBaseline,
  type NoteMoveBaseline,
} from "./note-move-baseline.mts";
import { dragTowardCenter } from "./note-move-drag.mts";
import {
  canvasBackgroundAt,
  draggableNoteIds,
  fontsReady,
  noteIdAtPoint,
  noteWorldPosition,
  selectedNoteIds,
  showPointerDot,
  voteStickerCount,
} from "./note-move-probe-page.mjs";

const app = process.env.AUTH_APP_TEST_URL;
const latencyMs = Number(process.env.NOTE_MOVE_PROBE_LATENCY_MS ?? 80);
const only = process.env.NOTE_MOVE_PROBE_SCENARIOS?.split(",").filter(Boolean);
const outPath = process.env.NOTE_MOVE_PROBE_OUT;

type Frame = { at: number; direction: "sent" | "received"; message: Wire };
type Wire = {
  type: string;
  operationId?: string;
  status?: string;
  reason?: string;
  message?: string;
  timer?: { status?: string };
};
type Member = {
  page: Page;
  frames: Frame[];
  name: string;
  // サーバーからの通知を1件、本人の接続へ差し込む（時間切れなど、起こすのに時間がかかる通知用）。
  inject: (message: Record<string, unknown>) => void;
  // 本人の接続を切る（RoomDO の再起動や回線の瞬断と同じ形）。画面は自分で接続し直す。
  drop: () => Promise<void>;
  // 本人の接続から RoomDO へメッセージを1件送る（進行の操作など、画面を通すと手順が長いもの用）。
  // 画面の送信と同じ遅延・順序で届く。
  send: (message: Record<string, unknown>) => void;
};
type Box = { x: number; y: number; width: number; height: number };
type Attempt = {
  scenario: string;
  member: string;
  noteId: string;
  landed: boolean;
  // 失敗の分類。landed のときは null。
  reason: string | null;
  detail?: string;
};
type ScenarioResult = {
  scenario: string;
  description: string;
  attempts: number;
  landed: number;
  failed: number;
  reasons: Record<string, number>;
  error?: string;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function openMember(
  browser: Browser,
  name: string,
  email: string,
): Promise<Member> {
  const videoDir = process.env.NOTE_MOVE_PROBE_VIDEO;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(videoDir
      ? { recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } } }
      : {}),
  });
  if (videoDir) await context.addInitScript(showPointerDot);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const frames: Frame[] = [];
  let deliver: ((payload: string) => void) | null = null;
  let drop: (() => Promise<void>) | null = null;
  let forward: ((payload: string) => void) | null = null;
  // 本番に近い往復遅延を入れる。ローカルの 1ms では競合の窓が開かない。
  await page.routeWebSocket(/\/ws(?:\?|$)/, (socket) => {
    const server = socket.connectToServer();
    let open = true;
    drop = async () => {
      open = false;
      await Promise.all([
        socket.close({ code: 1012, reason: "probe reconnect" }),
        server.close({ code: 1012, reason: "probe reconnect" }),
      ]);
    };
    deliver = (payload) => {
      frames.push({
        at: Date.now(),
        direction: "received",
        message: JSON.parse(payload) as Wire,
      });
      socket.send(payload);
    };
    forward = (payload) => {
      frames.push({
        at: Date.now(),
        direction: "sent",
        message: JSON.parse(payload) as Wire,
      });
      setTimeout(() => {
        if (!open) return;
        try {
          server.send(payload);
        } catch {
          // 終了処理中の送信は捨てる。
        }
      }, latencyMs);
    };
    socket.onMessage((payload) => forward?.(String(payload)));
    server.onMessage((payload) => {
      setTimeout(() => {
        // 切った後に届いた分は本人へ渡らない。
        if (!open) return;
        frames.push({
          at: Date.now(),
          direction: "received",
          message: JSON.parse(String(payload)) as Wire,
        });
        try {
          socket.send(payload);
        } catch {
          // 終了処理中の受信は捨てる。
        }
      }, latencyMs);
    });
  });
  await page.goto(`${app}/login?next=%2Fdev%2Fverify`);
  await page.getByLabel("メールアドレス", { exact: true }).fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill("password");
  await page
    .getByRole("button", { name: "開発用ユーザーでログイン", exact: true })
    .click();
  await page.waitForURL(`${app}/dev/verify`);
  return {
    page,
    frames,
    name,
    inject: (message) => deliver?.(JSON.stringify(message)),
    drop: async () => {
      await drop?.();
    },
    send: (message) => forward?.(JSON.stringify(message)),
  };
}

async function openRoom(
  browser: Browser,
  checkpoint: string,
): Promise<[Member, Member]> {
  const actor = await openMember(browser, "A", "owner@example.test");
  const peer = await openMember(browser, "B", "member@example.test");
  await Promise.all([
    actor.page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/verification/rooms") &&
        response.request().method() === "POST",
    ),
    actor.page
      .getByRole("button", { name: new RegExp(`^${checkpoint} `) })
      .click(),
  ]);
  const fixed = actor.page.getByRole("link", {
    name: "このルームを固定して開く（追従なし）",
  });
  await fixed.waitFor();
  const href = await fixed.getAttribute("href");
  if (!href) throw new Error("検証ルームのURLがありません。");
  for (const member of [actor, peer]) {
    await member.page.goto(`${app}${href}`);
    await member.page.getByTestId("board-canvas").waitFor();
    await member.page.evaluate(fontsReady);
    await member.page
      .getByRole("button", { name: "ズームを100%に戻す" })
      .click();
  }
  for (const member of [actor, peer]) await closeDialogs(member);
  const startSharing = actor.page.getByRole("button", {
    name: "最初の人を開始",
    exact: true,
  });
  if (await startSharing.count()) await startSharing.click();
  else if (
    (await actor.page.getByTestId("room-timer").getAttribute("data-status")) !==
    "running"
  )
    await actor.page.getByTestId("room-timer").click();
  for (const member of [actor, peer]) await waitTimer(member, "running");
  await wait(600);
  for (const member of [actor, peer]) await closeDialogs(member);
  return [actor, peer];
}

// 入室時に開くステップガイドなどを閉じ、ボードを操作できる状態にする。
async function closeDialogs(member: Member): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await wait(300);
    if (
      (await member.page.locator('[data-slot="dialog-overlay"]').count()) === 0
    )
      return;
    await member.page.keyboard.press("Escape");
  }
}

async function waitTimer(member: Member, status: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (
      (await member.page
        .getByTestId("room-timer")
        .getAttribute("data-status")) === status
    )
      return;
    await wait(100);
  }
  throw new Error(`タイマーが ${status} になりません。`);
}

// ボード（通常・2軸マップ）に置かれた付箋。マイ付箋の一覧は含めない。
const noteSelector = (id: string) =>
  `[data-testid="note-card"][data-note-id="${id}"]:not([data-testid="private-notes-toolbar"] *)`;

async function box(member: Member, id: string): Promise<Box | null> {
  return member.page.locator(noteSelector(id)).first().boundingBox();
}

// 画面移動や拡大率に左右されないよう、合否はボード上の座標で比べる。
async function world(
  member: Member,
  id: string,
): Promise<{ x: number; y: number; scale: number } | null> {
  const card = member.page.locator(noteSelector(id)).first();
  if ((await card.count()) === 0) return null;
  const position: { x: number; y: number; scale: number } | null =
    await card.evaluate(noteWorldPosition);
  return position;
}

async function mapDragStep(
  member: Member,
  id: string,
  step: { dx: number; dy: number },
): Promise<{ dx: number; dy: number }> {
  const note = await box(member, id);
  if (!note) return step;
  const plane = await member.page
    .locator('[data-testid="idea-value-feasibility-map-plane"]')
    .first()
    .boundingBox();
  return dragTowardCenter(note, plane, step);
}

// 画面の中央寄りにあり、ほかの付箋やHUDに隠れていない共有付箋を選ぶ。
async function draggableNotes(member: Member): Promise<string[]> {
  return member.page.evaluate<string[]>(draggableNoteIds);
}

type DragOptions = {
  dx: number;
  dy: number;
  steps?: number;
  holdMs?: number;
  // 掴んで動かしている途中で差し込む処理（相手の操作やタイマー）。
  during?: () => Promise<void>;
  // 速く振りながら離したときの入力。離す直前の移動が「ボタンは離れている」状態で、
  // 離す合図より先に届く。
  releasedMove?: boolean;
  // 押した直後に振って離したときの入力。ボタンを押したままの移動が1つも届かず、
  // 「ボタンは離れている」移動と離す合図だけが届く。
  releasedMoveOnly?: boolean;
};

// 「ボタンは離れている」状態の移動を1つ入れる。速く振りながら離すと、離す直前の移動が
// この形で離す合図より先に届く（Playwright のマウスでは作れないので、ブラウザへ直接入力する）。
// 呼んだ後に mouse.up() で離す合図を送る。
async function releasedMoveTo(
  member: Member,
  x: number,
  y: number,
): Promise<void> {
  const cdp = await member.page.context().newCDPSession(member.page);
  try {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      buttons: 0,
    });
  } finally {
    await cdp.detach();
  }
  // 位置は Playwright の持つ座標と合わせる。ここでは pointermove は増えない。
  await member.page.mouse.move(x, y);
}

// 掴む→動かす→離す。離した時点で付箋があるべき画面上の位置を返す。
async function dragNote(
  member: Member,
  id: string,
  options: DragOptions,
): Promise<{ expected: { x: number; y: number } } | null> {
  const before = await box(member, id);
  const origin = await world(member, id);
  if (!before || !origin) return null;
  const x = before.x + before.width * 0.4;
  const y = before.y + before.height * 0.4;
  // 先の操作で別の付箋が重なった場合は、計測の対象から外す（別の付箋を掴んでしまうため）。
  const hit = await member.page.evaluate<string | null, [number, number]>(
    noteIdAtPoint,
    [x, y],
  );
  if (hit !== id || x < 160 || y < 200 || x > 1440 - 300 || y > 900 - 160)
    return null;
  const mouse = member.page.mouse;
  await mouse.move(x, y);
  await mouse.down();
  if (options.releasedMoveOnly) {
    await releasedMoveTo(member, x + options.dx, y + options.dy);
    await mouse.up();
    return {
      expected: {
        x: origin.x + options.dx / origin.scale,
        y: origin.y + options.dy / origin.scale,
      },
    };
  }
  const steps = options.steps ?? 6;
  const half = Math.ceil(steps / 2);
  await mouse.move(x + options.dx / 2, y + options.dy / 2, { steps: half });
  if (options.during) await options.during();
  if (options.holdMs) await wait(options.holdMs);
  if (options.releasedMove) {
    await mouse.move(x + options.dx * 0.8, y + options.dy * 0.8, {
      steps: Math.max(1, steps - half - 1),
    });
    await releasedMoveTo(member, x + options.dx, y + options.dy);
  } else
    await mouse.move(x + options.dx, y + options.dy, { steps: steps - half });
  await mouse.up();
  return {
    expected: {
      x: origin.x + options.dx / origin.scale,
      y: origin.y + options.dy / origin.scale,
    },
  };
}

// 送った確定に結果が返り切るまで待つ（上限つき）。
async function settle(members: Member[], since: number): Promise<void> {
  const deadline = Date.now() + 4_000;
  await wait(latencyMs * 2 + 150);
  while (Date.now() < deadline) {
    const waiting = members.some((member) => {
      const recent = member.frames.filter((frame) => frame.at >= since);
      const commits = recent.filter(
        (frame) =>
          frame.direction === "sent" &&
          frame.message.type === "note:move:commit",
      );
      return commits.some(
        (commit) =>
          !recent.some(
            (frame) =>
              frame.direction === "received" &&
              frame.message.type === "note:move:result" &&
              frame.message.operationId === commit.message.operationId &&
              frame.message.status !== "active",
          ),
      );
    });
    if (!waiting) break;
    await wait(50);
  }
  await wait(latencyMs * 2 + 250);
}

// 1回の操作の間に本人の接続を流れたメッセージから、失敗の理由を1つに決める。
function classify(member: Member, since: number): [string, string] {
  const recent = member.frames.filter((frame) => frame.at >= since);
  const sent = (type: string) =>
    recent.filter(
      (frame) => frame.direction === "sent" && frame.message.type === type,
    );
  const received = recent.filter((frame) => frame.direction === "received");
  const result = (status: string) =>
    received.find(
      (frame) =>
        frame.message.type === "note:move:result" &&
        frame.message.status === status,
    );
  // 断られた後に最新の版で送り直して保存できた回は、最後の確定の結果で決める。
  const lastCommit = sent("note:move:commit").at(-1);
  if (
    lastCommit &&
    received.some(
      (frame) =>
        frame.message.type === "note:move:result" &&
        frame.message.operationId === lastCommit.message.operationId &&
        frame.message.status === "accepted",
    )
  )
    return ["accepted", "保存は成功した"];
  const rejected = result("rejected");
  if (rejected)
    return ["server-rejected", rejected.message.reason ?? "（理由の文面なし）"];
  const expired = result("expired");
  if (expired) return ["server-expired", expired.message.reason ?? ""];
  if (result("unknown")) return ["server-unknown", ""];
  const error = received.find((frame) => frame.message.type === "error");
  if (error) return ["server-error", error.message.message ?? ""];
  if (sent("note:move:start").length === 0)
    return ["never-started", "note:move:start を送っていない"];
  if (sent("note:move:cancel").length > 0) {
    const trigger = received
      .map((frame) => frame.message)
      .find((message) =>
        [
          "notes:moved",
          "note:updated",
          "note:deleted",
          "timer:updated",
          "phase:updated",
          "snapshot",
          "decision:updated",
          "idea-map:state",
        ].includes(message.type),
      );
    return [
      "client-cancelled",
      trigger
        ? `受信 ${trigger.type}${trigger.timer?.status ? `(${trigger.timer.status})` : ""} の後に本人側が取り消した`
        : "本人側が取り消した",
    ];
  }
  if (sent("note:move:commit").length === 0)
    return ["never-committed", "note:move:commit を送っていない"];
  if (result("accepted")) return ["accepted", "保存は成功した"];
  return ["no-result", "確定の結果が返っていない"];
}

async function judge(
  scenario: string,
  member: Member,
  watcher: Member,
  id: string,
  since: number,
  expected: { x: number; y: number } | null,
  // 同じ付箋を2人が動かした場合など、どちらかの位置に収束していればよいとき。
  alternatives: Array<{ x: number; y: number }> = [],
  // 掴む直前に相手の移動が届くと、画面上の基準がずれる。そのずれまでは「動かせた」と数える。
  // 広げた許容で、断られて相手の位置へ戻った回を成功に数えないよう、RoomDO の受理も確かめる。
  tolerance = 2,
): Promise<Attempt> {
  const base = { scenario, member: member.name, noteId: id };
  if (!expected)
    return { ...base, landed: false, reason: "probe-skipped", detail: "" };
  let mine = await world(member, id);
  let theirs = await world(watcher, id);
  const saved = tolerance <= 2 || classify(member, since)[0] === "accepted";
  const near = (
    a: { x: number; y: number } | null,
    b: { x: number; y: number },
  ) => a !== null && Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2;
  const close = (a: { x: number; y: number } | null) =>
    a !== null &&
    Math.abs(a.x - expected.x) <= tolerance &&
    Math.abs(a.y - expected.y) <= tolerance;
  if (mine && !near(theirs, mine)) {
    // 相手の画面は他者の移動を滑らかに追う。追い付く時間を1回だけ待つ。
    await wait(800);
    mine = await world(member, id);
    theirs = await world(watcher, id);
  }
  if (saved && close(mine) && mine && near(theirs, mine))
    return { ...base, landed: true, reason: null };
  if (mine && near(theirs, mine) && alternatives.some((p) => near(mine, p)))
    return {
      ...base,
      landed: false,
      reason: "overwritten-by-peer",
      detail: "相手の移動先に収束した",
    };
  const at = (p: { x: number; y: number } | null) =>
    p ? `(${Math.round(p.x)},${Math.round(p.y)})` : "なし";
  if (mine && near(mine, expected) && !near(theirs, mine)) {
    return {
      ...base,
      landed: false,
      reason: "diverged",
      detail: `本人の画面では動いたが相手の画面と位置が違う / 期待${at(expected)} 本人${at(mine)} 相手${at(theirs)}`,
    };
  }
  const [classified, detail] = classify(member, since);
  // 保存は成功したのに、離した位置にない。
  const reason =
    classified === "accepted" ? "accepted-but-displaced" : classified;
  return {
    ...base,
    landed: false,
    reason,
    detail: `${detail} / 期待${at(expected)} 本人${at(mine)} 相手${at(theirs)}`,
  };
}

// 本人の接続に最後に届いた、ステップの版。
function latestPhaseRevision(member: Member): number | null {
  for (const frame of [...member.frames].reverse()) {
    const message = frame.message as Wire & { phaseRevision?: number };
    if (
      frame.direction === "received" &&
      (message.type === "snapshot" || message.type === "phase:updated") &&
      typeof message.phaseRevision === "number"
    )
      return message.phaseRevision;
  }
  return null;
}

// 全員の発表が終わると自動で出る予告を「まって！」と同じ操作で止める。帯が付箋に重なって
// 掴めなくなり、5 秒で勝手に次のステップへ進むため。届かなければ false。
async function holdSharingNotice(member: Member): Promise<boolean> {
  type Notice = { noticeId: string; trigger: string } | null;
  const latest = (): Notice | undefined => {
    const frame = [...member.frames]
      .reverse()
      .find(
        ({ direction, message }) =>
          direction === "received" && message.type === "phase:notice",
      );
    return (frame?.message as (Wire & { notice?: Notice }) | undefined)?.notice;
  };
  const deadline = Date.now() + 4_000;
  let held = false;
  while (Date.now() < deadline) {
    const notice = latest();
    if (held && notice === null) return true;
    if (!held && notice?.trigger === "sharing") {
      held = true;
      member.send({ type: "phase:hold", noticeId: notice.noticeId });
    }
    await wait(50);
  }
  return false;
}

// 共有の発表順を全員パスで一巡させ、次のステップへ進める状態にする。
async function completeSharing(member: Member): Promise<boolean> {
  type Sharing = {
    revision: string;
    status: string;
    startsAt: number | null;
  };
  const latest = (): Sharing | null => {
    for (const frame of [...member.frames].reverse()) {
      const message = frame.message as Wire & { sharing?: Sharing | null };
      if (
        frame.direction === "received" &&
        (message.type === "sharing:updated" || message.type === "snapshot") &&
        message.sharing
      )
        return message.sharing;
    }
    return null;
  };
  const deadline = Date.now() + 15_000;
  let sent: string | null = null;
  while (Date.now() < deadline) {
    const sharing = latest();
    if (sharing?.status === "complete") {
      if (!(await holdSharingNotice(member))) {
        console.error("共有の一巡の予告を止められませんでした。");
        return false;
      }
      await wait(600);
      await closeDialogs(member);
      return true;
    }
    // 次の発表が始まる前（startsAt が先の時刻）のパスは受け付けられない。
    if (
      sharing?.status === "active" &&
      sharing.startsAt === null &&
      sharing.revision !== sent
    ) {
      sent = sharing.revision;
      member.send({
        type: "sharing:advance",
        revision: sharing.revision,
        outcome: "passed",
      });
    }
    await wait(100);
  }
  return false;
}

type Scenario = {
  id: string;
  description: string;
  checkpoint: string;
  // 1ルームで1回しか試せない場面を、新しいルームで繰り返す回数。
  rooms?: number;
  run: (
    actor: Member,
    peer: Member,
    record: (a: Attempt) => void,
  ) => Promise<void>;
};

const offsets = [
  { dx: 60, dy: 30 },
  { dx: -50, dy: 40 },
  { dx: 40, dy: -45 },
  { dx: -60, dy: -30 },
];

const scenarios: Scenario[] = [
  {
    id: "solo",
    description: "1人が順に別々の付箋を動かす（基準）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 12; i++) {
        const id = ids[i % ids.length];
        const since = Date.now();
        const drag = await dragNote(actor, id, offsets[i % offsets.length]);
        await settle([actor, peer], since);
        record(
          await judge("solo", actor, peer, id, since, drag?.expected ?? null),
        );
      }
    },
  },
  {
    id: "flick-release",
    description:
      "速く振りながら離す（離す直前の移動が、ボタンが離れた状態で先に届く）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 12; i++) {
        const id = ids[i % ids.length];
        const since = Date.now();
        const drag = await dragNote(actor, id, {
          ...offsets[i % offsets.length],
          steps: 3,
          releasedMove: true,
        });
        await settle([actor, peer], since);
        record(
          await judge(
            "flick-release",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
      }
    },
  },
  {
    id: "flick-release-first-move",
    description:
      "付箋を押した直後に振って離す（ボタンを押したままの移動が届かず、ボタンが離れた移動と離す合図だけが届く）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 12; i++) {
        const id = ids[i % ids.length];
        const since = Date.now();
        const drag = await dragNote(actor, id, {
          ...offsets[i % offsets.length],
          releasedMoveOnly: true,
        });
        await settle([actor, peer], since);
        record(
          await judge(
            "flick-release-first-move",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
      }
    },
  },
  {
    id: "flick-release-press",
    description:
      "付箋を押して、動き出す前（数px）に離す。離す直前の移動が、ボタンが離れた状態で先に届く。付箋が選ばれる",
    checkpoint: "1-3",
    async run(actor, _peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 12; i++) {
        const id = ids[i % ids.length];
        const target = await box(actor, id);
        if (!target) continue;
        const x = target.x + target.width * 0.4;
        const y = target.y + target.height * 0.4;
        const base = {
          scenario: "flick-release-press",
          member: "A",
          noteId: id,
        };
        if (
          (await actor.page.evaluate<string | null, [number, number]>(
            noteIdAtPoint,
            [x, y],
          )) !== id
        )
          continue;
        const mouse = actor.page.mouse;
        await mouse.move(x, y);
        await mouse.down();
        await releasedMoveTo(actor, x + 2, y + 1);
        await mouse.up();
        await wait(300);
        const selected = await actor.page.evaluate<string[]>(selectedNoteIds);
        record(
          selected.includes(id)
            ? { ...base, landed: true, reason: null }
            : {
                ...base,
                landed: false,
                reason: "not-selected",
                detail: "押して離した付箋が選ばれていない",
              },
        );
        await actor.page.keyboard.press("Escape");
        await wait(150);
      }
    },
  },
  {
    id: "flick-release-marquee",
    description:
      "ボードの空いた所から範囲選択を引き、速く振りながら離す（離す直前の移動が、ボタンが離れた状態で先に届く）",
    checkpoint: "1-3",
    async run(actor, _peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 12; i++) {
        const id = ids[i % ids.length];
        const target = await box(actor, id);
        if (!target) continue;
        // 付箋の外側の空いた所から、付箋の中まで枠を引く。
        const corners = [
          [target.x - 24, target.y - 24],
          [target.x + target.width + 24, target.y - 24],
          [target.x - 24, target.y + target.height + 24],
          [target.x + target.width + 24, target.y + target.height + 24],
        ] as const;
        const [fromX, fromY] = corners[i % corners.length];
        const toX = target.x + target.width / 2;
        const toY = target.y + target.height / 2;
        if (
          !(await actor.page.evaluate<boolean, [number, number]>(
            canvasBackgroundAt,
            [fromX, fromY],
          ))
        )
          continue;
        const base = {
          scenario: "flick-release-marquee",
          member: "A",
          noteId: id,
        };
        const mouse = actor.page.mouse;
        await mouse.move(fromX, fromY);
        await mouse.down();
        await mouse.move(
          fromX + (toX - fromX) * 0.8,
          fromY + (toY - fromY) * 0.8,
          { steps: 3 },
        );
        await releasedMoveTo(actor, toX, toY);
        await mouse.up();
        await wait(300);
        const selected = await actor.page.evaluate<string[]>(selectedNoteIds);
        record(
          selected.includes(id)
            ? { ...base, landed: true, reason: null }
            : {
                ...base,
                landed: false,
                reason: "selection-reverted",
                detail: `枠に入れた付箋が選ばれていない（選択 ${selected.length} 枚）`,
              },
        );
        await actor.page.keyboard.press("Escape");
        await wait(150);
      }
    },
  },
  {
    id: "flick-release-vote-sticker",
    description:
      "投票シールをパレットから付箋へ運び、速く振りながら離す。貼ったシールを別の付箋へ運ぶ操作も同じ入力で試す",
    checkpoint: "1-4",
    rooms: 3,
    async run(actor, _peer, record) {
      const ids = await draggableNotes(actor);
      const count = async (id: string) =>
        actor.page.locator(noteSelector(id)).first().evaluate(voteStickerCount);
      // 掴む→動かす→ボタンが離れた移動→離す。
      const carry = async (
        from: { x: number; y: number },
        to: { x: number; y: number },
      ) => {
        const mouse = actor.page.mouse;
        await mouse.move(from.x, from.y);
        await mouse.down();
        await mouse.move(
          from.x + (to.x - from.x) * 0.8,
          from.y + (to.y - from.y) * 0.8,
          { steps: 4 },
        );
        await releasedMoveTo(actor, to.x, to.y);
        await mouse.up();
        await wait(latencyMs * 2 + 500);
      };
      const pointOn = async (id: string, rx: number, ry: number) => {
        const target = await box(actor, id);
        return target
          ? {
              x: target.x + target.width * rx,
              y: target.y + target.height * ry,
            }
          : null;
      };
      for (let i = 0; i < 4; i++) {
        // シールを貼った付箋は使い回さない（貼ってあるシールの上へ離すことになるため）。
        const first = ids[2 * i] as string | undefined;
        const second = ids[2 * i + 1] as string | undefined;
        if (!first || !second) break;
        // 残りのあるシール（使い切った種類は、押すと取り消す別の操作になる）。
        const palette = actor.page
          .locator(
            '[data-vote-palette] fieldset button:not([disabled]):not([aria-describedby*="-withdraw"])',
          )
          .first();
        const from = await palette.boundingBox().catch(() => null);
        const to = await pointOn(first, 0.3, 0.6);
        if (!from || !to) continue;
        const before = await count(first);
        await carry(
          { x: from.x + from.width / 2, y: from.y + from.height / 2 },
          to,
        );
        const placed = (await count(first)) === before + 1;
        record({
          scenario: "flick-release-vote-sticker",
          member: "A",
          noteId: first,
          landed: placed,
          reason: placed ? null : "sticker-not-placed",
          ...(placed
            ? {}
            : { detail: "パレットから運んだシールが付箋に貼られていない" }),
        });
        if (!placed) continue;
        // 貼ったシールを、別の付箋へ運ぶ。
        // 自分の票の札は、付箋の外の層（盤面）か付箋の中に描かれる。
        const sticker = await actor.page
          .locator(
            `[data-testid="board-vote-badge-${first}"] [data-vote-own-badge] button, ${noteSelector(first)} [data-vote-own-badge] button`,
          )
          .first()
          .boundingBox()
          .catch(() => null);
        const next = await pointOn(second, 0.3, 0.6);
        if (!sticker || !next) continue;
        const beforeSecond = await count(second);
        await carry(
          {
            x: sticker.x + sticker.width / 2,
            y: sticker.y + sticker.height / 2,
          },
          next,
        );
        const moved =
          (await count(second)) === beforeSecond + 1 &&
          (await count(first)) === before;
        record({
          scenario: "flick-release-vote-sticker",
          member: "A",
          noteId: second,
          landed: moved,
          reason: moved ? null : "sticker-not-moved",
          ...(moved
            ? {}
            : {
                detail: `貼ったシールが、運んだ先の付箋へ移っていない（元 ${before}→${await count(first)}、先 ${beforeSecond}→${await count(second)}、${i}回目）`,
              }),
        });
      }
    },
  },
  {
    id: "select-then-drag",
    description: "付箋を1回押して選んでから、同じ付箋を動かす",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 8; i++) {
        const id = ids[i % ids.length];
        const target = await box(actor, id);
        if (!target) continue;
        await actor.page.mouse.click(
          target.x + target.width * 0.4,
          target.y + target.height * 0.4,
        );
        await wait(150);
        const since = Date.now();
        const drag = await dragNote(actor, id, offsets[i % offsets.length]);
        await settle([actor, peer], since);
        record(
          await judge(
            "select-then-drag",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
        await actor.page.keyboard.press("Escape");
      }
    },
  },
  {
    id: "double-click-then-drag",
    description:
      "付箋を2回押した（本文の編集が開く）あと、そのまま同じ付箋を動かす",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 8; i++) {
        const id = ids[i % ids.length];
        const target = await box(actor, id);
        if (!target) continue;
        const x = target.x + target.width * 0.4;
        const y = target.y + target.height * 0.4;
        await actor.page.mouse.click(x, y);
        await wait(250);
        await actor.page.mouse.click(x, y);
        await wait(250);
        const since = Date.now();
        const drag = await dragNote(actor, id, offsets[i % offsets.length]);
        await settle([actor, peer], since);
        const attempt = await judge(
          "double-click-then-drag",
          actor,
          peer,
          id,
          since,
          drag?.expected ?? null,
        );
        const editing =
          (await actor.page
            .locator(noteSelector(id))
            .first()
            .getAttribute("data-editing")) === "true";
        record(
          !attempt.landed && attempt.reason === "never-started" && editing
            ? {
                ...attempt,
                reason: "blocked-by-editing",
                detail: "本文の編集中で、付箋を掴めない",
              }
            : attempt,
        );
        await actor.page.keyboard.press("Escape");
        await actor.page.mouse.click(360, 220);
        await wait(150);
      }
    },
  },
  {
    id: "share-then-move",
    description:
      "共有ステップでマイ付箋をボードへ出し、置いた直後にもう一度動かす",
    checkpoint: "1-2",
    rooms: 8,
    async run(actor, peer, record) {
      // 共有できるのは今の発表者だけ。発表者の側で操作する。
      const waits = async (member: Member) =>
        (await member.page.getByText("自分の番で発表できます").count()) > 0;
      const waiting = await waits(actor);
      // 最初の発表者は検証ルームごとに変わる。2人とも順番待ちのルームは数えない。
      if (waiting && (await waits(peer))) return;
      const sharer = waiting ? peer : actor;
      const watcher = waiting ? actor : peer;
      const card = sharer.page
        .locator(
          '[data-testid="private-notes-toolbar"] [data-testid="note-card"][data-note-id]',
        )
        .filter({ visible: true })
        .first();
      const id = await card.getAttribute("data-note-id");
      const from = await card.boundingBox();
      if (!id || !from) throw new Error("マイ付箋がありません。");
      const mouse = sharer.page.mouse;
      await mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await mouse.down();
      await mouse.move(700, 320, { steps: 8 });
      await mouse.up();
      // 共有の確定が返る前に掴み直す。
      await wait(60);
      const since = Date.now();
      const drag = await dragNote(sharer, id, { dx: 70, dy: 40 });
      if (process.env.NOTE_MOVE_PROBE_VIDEO)
        console.error(`動画: ${await sharer.page.video()?.path()}`);
      await settle([sharer, watcher], since);
      await wait(600);
      const attempt = await judge(
        "share-then-move",
        sharer,
        watcher,
        id,
        since,
        drag?.expected ?? null,
      );
      record(
        drag
          ? attempt
          : {
              ...attempt,
              reason: "not-on-board",
              detail: "共有した付箋がボードに出ていない",
            },
      );
    },
  },
  {
    id: "drop-below-short-panel",
    description:
      "共有ステップで発表を終えてマイ付箋を出し切った人が、短くなった欄の下（欄の列の何も見えていない所）へ共有付箋を離す",
    checkpoint: "1-2",
    rooms: 6,
    async run(actor, peer, record) {
      // マイ付箋を出せるのは今の発表者だけ。発表者の側で操作する。
      const waits = async (member: Member) =>
        (await member.page.getByText("自分の番で発表できます").count()) > 0;
      const waiting = await waits(actor);
      // 最初の発表者は検証ルームごとに変わる。2人とも順番待ちのルームは数えない。
      if (waiting && (await waits(peer))) return;
      const sharer = waiting ? peer : actor;
      const watcher = waiting ? actor : peer;
      const mouse = sharer.page.mouse;
      // マイ付箋を盤面へ出し切る。欄は見出しだけの短い箱になり、欄の列の下側には何も見えなくなる。
      const cards = sharer.page
        .locator(
          '[data-testid="private-notes-toolbar"] [data-testid="note-card"][data-note-id]',
        )
        .filter({ visible: true });
      for (let i = 0; i < 4 && (await cards.count()) > 0; i++) {
        const from = await cards.first().boundingBox();
        if (!from) break;
        await mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await mouse.down();
        await mouse.move(420 + i * 40, 300 + i * 30, { steps: 8 });
        await mouse.up();
        await wait(latencyMs * 2 + 500);
      }
      // 次の人へ番を渡す。発表者の間は聞き手の長い欄に隠れないよう欄の列を避けて保存するので、
      // 番を渡した後（見えている欄だけを避ける間）の移動を数える。
      const passTurn = sharer.page.getByRole("button", { name: "次の人へ" });
      if ((await passTurn.count()) === 0) return;
      await passTurn.click();
      for (let i = 0; i < 100 && (await passTurn.count()) > 0; i++)
        await wait(100);
      // 次の人の発表が始まる（カウントダウンの間は盤面を動かせない）のを待つ。
      // 最後の発表者だったルームは発表が終わってタイマーが止まるので、数えない。
      const started = await waitTimer(sharer, "running").then(
        () => true,
        () => false,
      );
      if (!started) return;
      await closeDialogs(sharer);
      await wait(latencyMs * 2 + 500);
      const column = await sharer.page
        .getByTestId("private-notes-dock")
        .boundingBox();
      const panel = await sharer.page
        .getByTestId("private-notes-toolbar")
        .boundingBox();
      if (!column || !panel) throw new Error("マイ付箋の欄がありません。");
      const panelBottom = panel.y + panel.height;
      // 欄が短くなっていない（列の下側が空いていない）ルームは数えない。
      if (column.y + column.height - panelBottom < 260) return;
      const [id] = await draggableNotes(sharer);
      const note = id ? await box(sharer, id) : null;
      if (!id || !note) return;
      const since = Date.now();
      // 付箋の箱が欄の列に入り、見えている欄より下に来る所で離す。
      const drag = await dragNote(sharer, id, {
        dx: column.x + 20 - note.x,
        dy: panelBottom + 40 - note.y,
        steps: 12,
      });
      if (process.env.NOTE_MOVE_PROBE_VIDEO)
        console.error(`動画: ${await sharer.page.video()?.path()}`);
      await settle([sharer, watcher], since);
      await wait(600);
      record(
        await judge(
          "drop-below-short-panel",
          sharer,
          watcher,
          id,
          since,
          drag?.expected ?? null,
        ),
      );
    },
  },
  {
    id: "parallel-different-notes",
    description: "2人が同時に別々の付箋を動かす（グループ化の通常の使い方）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 12; i++) {
        const a = shared[(2 * i) % shared.length];
        const b = shared[(2 * i + 1) % shared.length];
        if (a === b) continue;
        const since = Date.now();
        const [dragA, dragB] = await Promise.all([
          dragNote(actor, a, { ...offsets[i % 4], holdMs: 120 }),
          dragNote(peer, b, { ...offsets[(i + 1) % 4], holdMs: 120 }),
        ]);
        await settle([actor, peer], since);
        record(
          await judge(
            "parallel-different-notes",
            actor,
            peer,
            a,
            since,
            dragA?.expected ?? null,
          ),
        );
        record(
          await judge(
            "parallel-different-notes",
            peer,
            actor,
            b,
            since,
            dragB?.expected ?? null,
          ),
        );
      }
    },
  },
  {
    id: "queued-while-peer-moves",
    description: "1人が3枚を続けて動かしている間に、相手が別の1枚を動かす",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 4; i++) {
        const mine = [0, 1, 2].map((k) => shared[(4 * i + k) % shared.length]);
        const theirs = shared[(4 * i + 3) % shared.length];
        if (new Set([...mine, theirs]).size < 4) continue;
        const since = Date.now();
        const peerDrag = dragNote(peer, theirs, {
          ...offsets[(i + 2) % 4],
          holdMs: 60,
        });
        const drags = [];
        for (const [k, id] of mine.entries())
          drags.push(
            await dragNote(actor, id, { ...offsets[(i + k) % 4], steps: 3 }),
          );
        const dragB = await peerDrag;
        await settle([actor, peer], since);
        for (const [k, id] of mine.entries())
          record(
            await judge(
              "queued-while-peer-moves",
              actor,
              peer,
              id,
              since,
              drags[k]?.expected ?? null,
            ),
          );
        record(
          await judge(
            "queued-while-peer-moves",
            peer,
            actor,
            theirs,
            since,
            dragB?.expected ?? null,
          ),
        );
      }
    },
  },
  {
    id: "after-peer-moved-same-note",
    description: "相手が動かし終えた直後の同じ付箋を、すぐに動かす",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 10; i++) {
        const id = shared[i % shared.length];
        // 相手が動かせなかった回は、この場面にならないので数えない。
        if (!(await dragNote(peer, id, { dx: 24, dy: 16, steps: 3 }))) continue;
        // 相手の確定が本人へ届く前後（遅延の0〜2倍）で掴む。
        await wait((latencyMs * 2 * (i % 5)) / 4);
        const since = Date.now();
        const drag = await dragNote(actor, id, offsets[i % 4]);
        await settle([actor, peer], since);
        record(
          await judge(
            "after-peer-moved-same-note",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
            [],
            45,
          ),
        );
      }
    },
  },
  {
    id: "multi-after-peer-moved",
    description:
      "2枚を選んで動かす直前に、相手がそのうちの1枚を動かし終える（選んだまとまりの移動）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      if (shared.length < 2) return;
      for (let i = 0; i < 10; i++) {
        const anchor = shared[i % shared.length];
        const other = shared[(i + 1) % shared.length];
        const anchorBox = await box(actor, anchor);
        const otherBox = await box(actor, other);
        if (!anchorBox || !otherBox) continue;
        // 掴む付箋を押して選び、Shift を押しながらもう1枚を足す。
        await actor.page.mouse.click(
          anchorBox.x + anchorBox.width * 0.4,
          anchorBox.y + anchorBox.height * 0.4,
        );
        await actor.page.keyboard.down("Shift");
        await actor.page.mouse.click(
          otherBox.x + otherBox.width * 0.4,
          otherBox.y + otherBox.height * 0.4,
        );
        await actor.page.keyboard.up("Shift");
        await wait(150);
        // 相手が動かせなかった回は、この場面にならないので数えない。
        const peerDrag = await dragNote(peer, other, {
          dx: 24,
          dy: 16,
          steps: 3,
        });
        if (!peerDrag) {
          await actor.page.keyboard.press("Escape");
          continue;
        }
        // 相手の確定が本人へ届く前後（遅延の0〜2倍）で掴む。
        await wait((latencyMs * 2 * (i % 5)) / 4);
        const origin = await world(actor, anchor);
        const since = Date.now();
        const drag = await dragNote(actor, anchor, offsets[i % 4]);
        await settle([actor, peer], since);
        await actor.page.keyboard.press("Escape");
        if (!drag || !origin) continue;
        // 掴んだ付箋は離した位置へ。相手が動かした付箋は、相手の位置から同じだけ動く。
        const delta = {
          x: drag.expected.x - origin.x,
          y: drag.expected.y - origin.y,
        };
        record(
          await judge(
            "multi-after-peer-moved",
            actor,
            peer,
            anchor,
            since,
            drag.expected,
          ),
        );
        record(
          await judge("multi-after-peer-moved", actor, peer, other, since, {
            x: peerDrag.expected.x + delta.x,
            y: peerDrag.expected.y + delta.y,
          }),
        );
      }
    },
  },
  {
    id: "multi-while-peer-holds",
    description:
      "相手が1枚を掴んだまま、その付箋を含む2枚を選んで動かし、相手が後から離す",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      if (shared.length < 2) return;
      for (let i = 0; i < 6; i++) {
        const anchor = shared[i % shared.length];
        const other = shared[(i + 1) % shared.length];
        const anchorBox = await box(actor, anchor);
        const otherBox = await box(actor, other);
        if (!anchorBox || !otherBox) continue;
        await actor.page.mouse.click(
          anchorBox.x + anchorBox.width * 0.4,
          anchorBox.y + anchorBox.height * 0.4,
        );
        await actor.page.keyboard.down("Shift");
        await actor.page.mouse.click(
          otherBox.x + otherBox.width * 0.4,
          otherBox.y + otherBox.height * 0.4,
        );
        await actor.page.keyboard.up("Shift");
        await wait(150);
        const origin = await world(actor, anchor);
        // 相手は掴んで少し動かし、本人が離した後もしばらく（送り直しの2回分より長く）持ったままにする。
        const peerDrag = dragNote(peer, other, {
          dx: 24,
          dy: 16,
          steps: 3,
          holdMs: 6_000,
        });
        await wait(500);
        const since = Date.now();
        const drag = await dragNote(actor, anchor, offsets[i % 4]);
        const held = await peerDrag;
        await settle([actor, peer], since);
        await wait(2_500);
        await actor.page.keyboard.press("Escape");
        if (!drag || !held || !origin) continue;
        const delta = {
          x: drag.expected.x - origin.x,
          y: drag.expected.y - origin.y,
        };
        record(
          await judge(
            "multi-while-peer-holds",
            actor,
            peer,
            anchor,
            since,
            drag.expected,
          ),
        );
        record(
          await judge("multi-while-peer-holds", actor, peer, other, since, {
            x: held.expected.x + delta.x,
            y: held.expected.y + delta.y,
          }),
        );
      }
    },
  },
  {
    id: "same-note-contention",
    description: "2人が同時に同じ付箋を掴む（どちらか一方は必ず負ける）",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 8; i++) {
        const id = shared[i % shared.length];
        const since = Date.now();
        const [dragA, dragB] = await Promise.all([
          dragNote(actor, id, { dx: 70, dy: 20, holdMs: 200 }),
          dragNote(peer, id, { dx: -70, dy: 20, holdMs: 200 }),
        ]);
        await settle([actor, peer], since);
        // 片方が掴めなかった回は競合にならないので数えない。
        if (!dragA || !dragB) continue;
        const alternatives = [dragA?.expected, dragB?.expected].filter(
          (p): p is { x: number; y: number } => !!p,
        );
        record(
          await judge(
            "same-note-contention",
            actor,
            peer,
            id,
            since,
            dragA?.expected ?? null,
            alternatives,
          ),
        );
        record(
          await judge(
            "same-note-contention",
            peer,
            actor,
            id,
            since,
            dragB?.expected ?? null,
            alternatives,
          ),
        );
      }
    },
  },
  {
    id: "timer-ends-while-dragging",
    description: "掴んでいる最中に時間切れの通知が届く",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 4; i++) {
        const id = ids[i % ids.length];
        const since = Date.now();
        // 時間切れの後も RoomDO は移動を受け付ける。通知だけを差し込み、本人側が
        // 自分から取り消さないかを見る。
        const drag = await dragNote(actor, id, {
          ...offsets[i % 4],
          holdMs: 200,
          during: async () =>
            actor.inject({
              type: "timer:updated",
              timer: { status: "ended", durationMs: 240_000 },
              serverNow: Date.now(),
            }),
        });
        await settle([actor, peer], since);
        record(
          await judge(
            "timer-ends-while-dragging",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
        await wait(latencyMs * 2 + 300);
      }
    },
  },
  {
    id: "queued-other-note-conflict",
    description:
      "3枚を続けて動かしている間に、先に離した別の1枚が消され、その移動だけが成立しなくなる",
    checkpoint: "1-3",
    // 消した付箋は本人の画面から外れるので、1ルームで試せる回数が少ない。
    rooms: 3,
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 4; i++) {
        const [first, gone, last] = [0, 1, 2].map(
          (k) => shared[3 * i + k] as string | undefined,
        );
        if (!first || !gone || !last) break;
        const since = Date.now();
        const dragFirst = await dragNote(actor, first, {
          ...offsets[i % 4],
          steps: 3,
        });
        if (
          !(await dragNote(actor, gone, { ...offsets[(i + 1) % 4], steps: 3 }))
        )
          continue;
        // 先の保存の結果が返る前に、並んでいる2枚目だけを成立しなくする。
        // 相手が消した通知だけを本人へ差し込み、関係のない1枚目・3枚目を本人側が捨てないかを見る。
        const dragLast = await dragNote(actor, last, {
          ...offsets[(i + 2) % 4],
          steps: 4,
          during: async () =>
            actor.inject({ type: "note:deleted", noteId: gone }),
        });
        await settle([actor, peer], since);
        for (const [id, drag] of [
          [first, dragFirst],
          [last, dragLast],
        ] as const)
          record(
            await judge(
              "queued-other-note-conflict",
              actor,
              peer,
              id,
              since,
              drag?.expected ?? null,
            ),
          );
      }
    },
  },
  {
    id: "reconnect-while-queued",
    description:
      "2枚を続けて離した直後、先の保存の結果が返る前に接続が切れて戻る",
    checkpoint: "1-3",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 4; i++) {
        const first = shared[(2 * i) % shared.length];
        const second = shared[(2 * i + 1) % shared.length];
        if (!first || !second || first === second) continue;
        const since = Date.now();
        const dragFirst = await dragNote(actor, first, {
          ...offsets[i % 4],
          steps: 3,
        });
        const dragSecond = await dragNote(actor, second, {
          ...offsets[(i + 1) % 4],
          steps: 3,
        });
        // 2枚目はまだ送っていない。切れて戻った後に、離した2枚が両方保存されるかを見る。
        const dropped = Date.now();
        await actor.drop();
        const deadline = Date.now() + 8_000;
        while (
          Date.now() < deadline &&
          !actor.frames.some(
            (frame) =>
              frame.at >= dropped &&
              frame.direction === "received" &&
              frame.message.type === "snapshot",
          )
        )
          await wait(50);
        await settle([actor, peer], dropped);
        for (const [id, drag] of [
          [first, dragFirst],
          [second, dragSecond],
        ] as const)
          record(
            await judge(
              "reconnect-while-queued",
              actor,
              peer,
              id,
              since,
              drag?.expected ?? null,
            ),
          );
      }
    },
  },
  {
    id: "step-advance-while-queued",
    description:
      "共有（1-2）で2枚を続けて離した直後、保存の結果が返る前にグループ化（1-3）へ進む",
    checkpoint: "1-2",
    // ステップは1ルームで1回しか進められない。
    rooms: 4,
    async run(actor, peer, record) {
      if (!(await completeSharing(actor))) return;
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const [first, second] = ids.filter((id) => peerIds.has(id));
      if (!first || !second) return;
      const phaseRevision = latestPhaseRevision(actor);
      if (phaseRevision === null) return;
      const since = Date.now();
      const dragFirst = await dragNote(actor, first, {
        ...offsets[0],
        steps: 3,
      });
      const dragSecond = await dragNote(actor, second, {
        ...offsets[1],
        steps: 3,
      });
      // 2枚目は1枚目の結果を待って並んでいて、まだ送っていない。そうなっていない回は数えない
      // （1枚目の結果が先に返ると、2枚目がステップより先に保存され、この場面にならない）。
      const recent = actor.frames.filter((frame) => frame.at >= since);
      const commits = recent.filter(
        (frame) =>
          frame.direction === "sent" &&
          frame.message.type === "note:move:commit",
      );
      if (
        !dragFirst ||
        !dragSecond ||
        commits.length !== 1 ||
        recent.some(
          (frame) =>
            frame.direction === "received" &&
            frame.message.type === "note:move:result" &&
            frame.message.operationId === commits[0].message.operationId &&
            frame.message.status !== "active",
        )
      ) {
        console.error(
          "step-advance-while-queued: 2枚目が並ぶ前に1枚目の結果が返ったため、この回は数えません。",
        );
        return;
      }
      // 進んだ後も、離した2枚が両方保存されるかを見る。
      actor.send({
        type: "phase:next",
        expectedPhase: { kind: "step", phase: 1, step: 2 },
        expectedRevision: phaseRevision,
      });
      const deadline = Date.now() + 8_000;
      while (
        Date.now() < deadline &&
        !actor.frames.some(
          (frame) =>
            frame.at >= since &&
            frame.direction === "received" &&
            frame.message.type === "phase:updated",
        )
      )
        await wait(50);
      const advanced = actor.frames.some(
        (frame) =>
          frame.at >= since &&
          frame.direction === "received" &&
          frame.message.type === "phase:updated",
      );
      if (!advanced) {
        const error = actor.frames.find(
          (frame) =>
            frame.at >= since &&
            frame.direction === "received" &&
            frame.message.type === "error" &&
            !frame.message.operationId,
        );
        console.error(
          `step-advance-while-queued: ステップが進まなかったため、この回は数えません。${error?.message.message ?? ""}`,
        );
        return;
      }
      await settle([actor, peer], since);
      for (const [id, drag] of [
        [first, dragFirst],
        [second, dragSecond],
      ] as const)
        record(
          await judge(
            "step-advance-while-queued",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
    },
  },
  {
    id: "adopt-mode-drag",
    description:
      "決定のステップ（3-5）で採用を選ぶ状態のまま、押した後の最初の1回で大きく動かして離す",
    checkpoint: "3-5",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      for (let i = 0; i < 8; i++) {
        const id = ids[i % ids.length];
        if (!id) continue;
        const since = Date.now();
        // 1回目で半分を一気に動かす。最初の動きを捨てると、その分だけ手前に保存される。
        const drag = await dragNote(actor, id, {
          ...offsets[i % offsets.length],
          steps: 2,
        });
        await settle([actor, peer], since);
        record(
          await judge(
            "adopt-mode-drag",
            actor,
            peer,
            id,
            since,
            drag?.expected ?? null,
          ),
        );
      }
    },
  },
  {
    id: "map-parallel",
    description: "2軸マップで2人が同時に別々の付箋を動かす",
    checkpoint: "3-2",
    async run(actor, peer, record) {
      const ids = await draggableNotes(actor);
      const peerIds = new Set(await draggableNotes(peer));
      const shared = ids.filter((id) => peerIds.has(id));
      for (let i = 0; i < 8; i++) {
        const a = shared[(2 * i) % shared.length];
        const b = shared[(2 * i + 1) % shared.length];
        if (!a || !b || a === b) continue;
        // 端の近くの付箋を外へ動かすと、マップの端で止まる（仕様）。中央へ向けて動かす。
        const [stepA, stepB] = await Promise.all([
          mapDragStep(actor, a, { dx: 30, dy: 20 }),
          mapDragStep(peer, b, { dx: -30, dy: 20 }),
        ]);
        const since = Date.now();
        const [dragA, dragB] = await Promise.all([
          dragNote(actor, a, { ...stepA, holdMs: 120 }),
          dragNote(peer, b, { ...stepB, holdMs: 120 }),
        ]);
        await settle([actor, peer], since);
        record(
          await judge(
            "map-parallel",
            actor,
            peer,
            a,
            since,
            dragA?.expected ?? null,
          ),
        );
        record(
          await judge(
            "map-parallel",
            peer,
            actor,
            b,
            since,
            dragB?.expected ?? null,
          ),
        );
      }
    },
  },
];

async function main(): Promise<void> {
  if (!app) {
    console.error(
      "AUTH_APP_TEST_URL に検証専用サーバー（npm run dev:verify）のURLを指定してください。",
    );
    process.exit(2);
  }
  const unknown = (only ?? []).filter(
    (id) => !scenarios.some((scenario) => scenario.id === id),
  );
  if (unknown.length > 0 || only?.length === 0) {
    console.error(
      `NOTE_MOVE_PROBE_SCENARIOS に無い場面名があります: ${unknown.join(", ") || "（空）"}。場面名: ${scenarios.map((scenario) => scenario.id).join(", ")}`,
    );
    process.exit(2);
  }
  if (!Number.isFinite(latencyMs) || latencyMs < 0) {
    console.error(
      "NOTE_MOVE_PROBE_LATENCY_MS は 0 以上の数で指定してください。",
    );
    process.exit(2);
  }
  const results: ScenarioResult[] = [];
  const failures: Attempt[] = [];
  for (const scenario of scenarios) {
    if (only && !only.includes(scenario.id)) continue;
    const attempts: Attempt[] = [];
    let error: string | undefined;
    for (let room = 0; room < (scenario.rooms ?? 1); room++) {
      let browser: Browser | undefined;
      try {
        browser = await chromium.launch();
        // 入室の読み込みが遅れることがあるので、1回だけやり直す。
        const [actor, peer] = await openRoom(
          browser,
          scenario.checkpoint,
        ).catch(() => openRoom(browser as Browser, scenario.checkpoint));
        // 掴めなかった回（別の付箋の下に隠れた等）は計測に数えない。
        await scenario.run(actor, peer, (attempt) => {
          if (attempt.reason !== "probe-skipped") attempts.push(attempt);
        });
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
        if (process.env.NOTE_MOVE_PROBE_DEBUG)
          for (const [index, context] of (browser?.contexts() ?? []).entries())
            await context
              .pages()[0]
              ?.screenshot({
                path: `${process.env.NOTE_MOVE_PROBE_DEBUG}/${scenario.id}-${room}-${index}.png`,
              })
              .catch(() => {});
      } finally {
        await browser?.close();
      }
    }
    const failed = attempts.filter((attempt) => !attempt.landed);
    failures.push(...failed);
    const reasons: Record<string, number> = {};
    for (const attempt of failed) {
      const key = attempt.reason ?? "unknown";
      reasons[key] = (reasons[key] ?? 0) + 1;
    }
    results.push({
      scenario: scenario.id,
      description: scenario.description,
      attempts: attempts.length,
      landed: attempts.length - failed.length,
      failed: failed.length,
      reasons,
      ...(error ? { error } : {}),
    });
    console.error(
      `${scenario.id}: ${attempts.length - failed.length}/${attempts.length} ${JSON.stringify(reasons)}${error ? ` error=${error}` : ""}`,
    );
  }
  const attempts = results.reduce((sum, r) => sum + r.attempts, 0);
  const landed = results.reduce((sum, r) => sum + r.landed, 0);
  const baseline = JSON.parse(
    await readFile(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "../../docs/loop/note-move-baseline.json",
      ),
      "utf8",
    ),
  ) as NoteMoveBaseline & { latencyMs: number };
  // 下限は決まった遅延で測った値。遅延を変えると競合の起き方が変わるので、比べない。
  const comparable = latencyMs === baseline.latencyMs;
  const comparison = compareWithBaseline(
    results,
    comparable ? baseline : { scenarios: {} },
  );
  const report = {
    measuredAt: new Date().toISOString(),
    latencyMs,
    attempts,
    landed,
    failed: attempts - landed,
    ...comparison,
    scenarios: results,
    failures,
  };
  const json = JSON.stringify(report, null, 2);
  if (outPath) await writeFile(outPath, `${json}\n`);
  console.log(json);
  const percent = (rate: number) => `${Math.round(rate * 100)}%`;
  for (const gap of comparison.regressions)
    console.error(
      `基準を下回りました: ${gap.scenario} ${percent(gap.landedRate)} < ${percent(gap.minLandedRate)}`,
    );
  for (const id of comparison.inconclusive)
    console.error(`計測できませんでした: ${id}`);
  for (const gap of comparison.improved)
    console.error(
      `基準を上回りました（直した PR で基準を引き上げる）: ${gap.scenario} ${percent(gap.landedRate)} > ${percent(gap.minLandedRate)}`,
    );
  if (!comparable)
    console.error(
      `下限は片道 ${baseline.latencyMs}ms で測った値です。${latencyMs}ms の結果は下限と比べていません。`,
    );
  if (comparison.regressions.length > 0) process.exitCode = 1;
  else if (comparison.inconclusive.length > 0 || !comparable)
    process.exitCode = 3;
}

// 計測そのものが動かなかったとき（ブラウザが無い、下限の JSON が壊れている等）は、
// 「下限を下回った」の exit 1 と区別する。
await main().catch((cause) => {
  console.error("計測を実行できませんでした:", cause);
  process.exitCode = 3;
});
