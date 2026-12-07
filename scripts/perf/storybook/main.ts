// 盤面の計測ストーリーだけを本番ビルドする Storybook 設定（scripts/perf/board-perf.mts から使う）。
import type { StorybookConfig } from "@storybook/nextjs-vite";
import base from "../../../.storybook/main";

const config: StorybookConfig = {
  ...base,
  stories: ["../../../features/room/containers/room-board-perf.stories.tsx"],
  staticDirs: ["../../../public"],
};

export default config;
