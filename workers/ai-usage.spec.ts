import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { meteredAi } from "./ai-usage";

const MODEL = "@cf/qwen/qwen3.8-27b";
const inputs = { messages: [{ role: "user", content: "a" }], max_tokens: 1000 };
/** 出力 1,000 トークンと、入力を 1 バイト 1 トークンとみた分。 */
const upper = Math.ceil(
  (JSON.stringify(inputs).length * 40_909 + 1000 * 290_909) / 1_000_000,
);

async function counted(): Promise<number | undefined> {
  const row = await env.DB.prepare(
    "SELECT neurons FROM ai_neuron_usage WHERE day=?",
  )
    .bind(new Date().toISOString().slice(0, 10))
    .first<{ neurons: number }>();
  return row?.neurons;
}

function setup(run: () => Promise<unknown>, db: D1Database = env.DB) {
  const waiting: Promise<unknown>[] = [];
  const ai = meteredAi({ run } as unknown as Ai, db, (promise) => {
    waiting.push(promise);
  });
  return {
    call: (model: string = MODEL) =>
      ai.run(model as typeof MODEL, inputs as never) as Promise<unknown>,
    settled: () => Promise.all(waiting),
  };
}

describe("ほかの AI 機能が使った量", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM ai_neuron_usage").run();
  });

  it("返事を待つ間は多めに見積もり、返ったら実際のトークン数に直す", async () => {
    let reply = (_: unknown) => {};
    const { call, settled } = setup(
      () =>
        new Promise((resolve) => {
          reply = resolve;
        }),
    );
    const result = call();
    await vi.waitFor(async () => expect(await counted()).toBe(upper));
    const response = {
      response: "{}",
      usage: { prompt_tokens: 1000, completion_tokens: 100 },
    };
    reply(response);
    expect(await result).toBe(response);
    await settled();
    // 1000 × 0.040909 + 100 × 0.290909 = 69.9999
    expect(await counted()).toBe(70);
  });

  it("付箋の検索のモデルは、1 日分でなく使った量だけを数える", async () => {
    const { call, settled } = setup(() =>
      Promise.resolve({
        choices: [],
        usage: { prompt_tokens: 1000, completion_tokens: 100 },
      }),
    );
    await call("@cf/google/gemma-4-26b-a4b-it");
    await settled();
    // 1000 × 0.009091 + 100 × 0.027273 = 11.8183
    expect(await counted()).toBe(12);
  });

  it.each([
    ["失敗", () => Promise.reject(new Error("3040"))],
    ["使った量の無い返事", () => Promise.resolve({ response: "{}" })],
  ])("%sは、多めの見積もりのまま残す", async (_, run) => {
    const { call, settled } = setup(run);
    await call().catch(() => {});
    await settled();
    expect(await counted()).toBe(upper);
  });

  it("単価を知らないモデルは、1 日の無料枠を使い切ったとみなす", async () => {
    const { call, settled } = setup(() => Promise.resolve({ response: "{}" }));
    await call("@cf/unknown/model");
    await settled();
    expect(await counted()).toBeGreaterThanOrEqual(10_000);
  });

  it("数えられなくても、AI の返事は止めず、待たせない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stuck = {
      prepare: () => ({ bind: () => ({ run: () => new Promise(() => {}) }) }),
    } as unknown as D1Database;
    const broken = {
      prepare: () => {
        throw new Error("D1 down");
      },
    } as unknown as D1Database;
    for (const db of [stuck, broken]) {
      const { call } = setup(() => Promise.resolve("席"), db);
      expect(await call()).toBe("席");
    }
    vi.restoreAllMocks();
  });
});
