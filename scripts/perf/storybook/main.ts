// 盤面の計測ストーリーだけを本番ビルドする Storybook 設定（scripts/perf/board-perf.mts から使う）。
// PERF_BOARD_NAMES=1 のときは、描き直した部品の内訳を名前で出せるよう、コードを縮めずにビルドする。
import type { StorybookConfig } from "@storybook/nextjs-vite";
import base from "../../../.storybook/main";

const config: StorybookConfig = {
  ...base,
  stories: ["../../../features/room/containers/room-board-perf.stories.tsx"],
  staticDirs: ["../../../public"],
  // Storybook の印付け・寸法・枠の表示は、ポインターが動くたびに要素の位置を測る。
  // アプリの外の重さが計測に混ざらないよう切る。
  features: {
    ...base.features,
    highlight: false,
    measure: false,
    outline: false,
  },
  viteFinal: async (config, options) => {
    const resolved = (await base.viteFinal?.(config, options)) ?? config;
    if (process.env.PERF_BOARD_NAMES !== "1") return resolved;
    return { ...resolved, build: { ...resolved.build, minify: false } };
  },
};

export default config;
