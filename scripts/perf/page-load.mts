// 公開ページの初回表示を測る（npm run perf:load）。LCP・読み込んだ JS の量・
// 最初のクリックの反応（INP の目安）を、CPU 等倍と 4 倍遅くして取る。
// 本番を測るときは utm_source=agent-check を付ける（アクセス解析で区別するため）。
//
//   PERF_LOAD_URLS="https://ideaboost.dev/?utm_source=agent-check" npm run perf:load
import { chromium } from "playwright";
import { installLoadProbe, readLoadMetrics } from "./page-load-page.mjs";

const urls = (
  process.env.PERF_LOAD_URLS ?? "https://ideaboost.dev/?utm_source=agent-check"
)
  .split(",")
  .filter(Boolean);
const cpuRates = (process.env.PERF_LOAD_CPU ?? "1,4").split(",").map(Number);

type LoadMetrics = {
  lcpMs: number;
  fcpMs: number;
  jsKb: number;
  totalKb: number;
  scripts: number;
  firstClickMs: number | null;
};

async function measure(url: string, cpu: number): Promise<LoadMetrics> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    await page.addInitScript(installLoadProbe);
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    // 最初のクリックの反応：ページの中ほど（見出しの下）を押す。
    await page.mouse.click(720, 450);
    await page.waitForTimeout(500);
    return (await page.evaluate(readLoadMetrics)) as LoadMetrics;
  } finally {
    await browser.close();
  }
}

for (const url of urls)
  for (const cpu of cpuRates) {
    const metrics = await measure(url, cpu);
    process.stdout.write(
      `${url} CPU${cpu}x LCP ${metrics.lcpMs}ms FCP ${metrics.fcpMs}ms ` +
        `JS ${metrics.jsKb}KB（${metrics.scripts} 本、圧縮後） 全体 ${metrics.totalKb}KB ` +
        `最初のクリック ${metrics.firstClickMs ?? "16ms 未満"}${metrics.firstClickMs ? "ms" : ""}\n`,
    );
  }
