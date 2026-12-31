// 声のほかの AI 機能が、その日に使った Workers AI の量（neurons）を数える（ADR 0076）。
// 声を送る前に合計を確かめるための記録で、ここで数える AI 機能は止めも待たせもしない。
import { z } from "zod";

/** Workers AI の無料枠。アカウント全体で 1 日、00:00 UTC に戻る。 */
export const FREE_NEURONS_PER_DAY = 10_000;

// 100 万トークンあたりの neurons。https://developers.cloudflare.com/workers-ai/platform/pricing/
const PRICES: Record<string, { input: number; output: number }> = {
  "@cf/qwen/qwen3.8-27b": { input: 40_909, output: 290_909 },
  "@cf/google/gemma-4-26b-a4b-it": { input: 9_091, output: 27_273 },
};

const UsageSchema = z.object({
  usage: z.object({
    prompt_tokens: z.number().positive(),
    completion_tokens: z.number().nonnegative(),
  }),
});

export function usageDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function neuronsFor(model: string, input: number, output: number): number {
  const price = PRICES[model];
  // 単価を知らない・出力の上限が無いなら、枠を使い切ったとみなす（声だけが止まる）。
  if (!price || !Number.isFinite(output)) return FREE_NEURONS_PER_DAY;
  return Math.ceil((input * price.input + output * price.output) / 1_000_000);
}

/** これ以上は使わない量。1 トークンは 1 バイト以上なので、入力はバイト数で見積もる。 */
function upperBound(model: string, inputs: unknown): number {
  const { max_tokens } = inputs as { max_tokens?: number };
  const bytes = new TextEncoder().encode(JSON.stringify(inputs)).length;
  return neuronsFor(model, bytes, max_tokens ?? Number.POSITIVE_INFINITY);
}

async function add(
  db: D1Database,
  day: string,
  neurons: number,
): Promise<boolean> {
  try {
    await db
      .prepare(
        `INSERT INTO ai_neuron_usage(day,neurons) VALUES(?,?)
         ON CONFLICT(day) DO UPDATE SET neurons=neurons+excluded.neurons`,
      )
      .bind(day, neurons)
      .run();
    return true;
  } catch {
    console.error("ai_neuron_usage_write_failed");
    return false;
  }
}

/** 使った量を数える AI。声のほかの AI 機能は、必ずこれを通して呼ぶ。 */
export function meteredAi(
  ai: Ai,
  db: D1Database,
  waitUntil: (promise: Promise<unknown>) => void,
): Ai {
  const run = (model: string, inputs: unknown, ...rest: unknown[]) => {
    const result = (ai.run as (...args: unknown[]) => Promise<unknown>).call(
      ai,
      model,
      inputs,
      ...rest,
    );
    const day = usageDay();
    const upper = upperBound(model, inputs);
    // 返事の前に多めに数えておき、使った量が分かったら差を戻す。分からなければ多めのまま残す。
    const reserved = add(db, day, upper);
    const actual = result.then(
      (value) => {
        const parsed = UsageSchema.safeParse(value);
        if (!parsed.success) return upper;
        const { prompt_tokens, completion_tokens } = parsed.data.usage;
        return neuronsFor(model, prompt_tokens, completion_tokens);
      },
      () => upper,
    );
    waitUntil(
      Promise.all([reserved, actual]).then(async ([counted, neurons]) => {
        const rest = counted ? neurons - upper : neurons;
        if (rest !== 0) await add(db, day, rest);
      }),
    );
    return result;
  };
  return { run } as unknown as Ai;
}
