export type TeamDeviceStatus = "saving" | "on" | "off" | "not-measured";

/** 運営チームだけが開く画面なので、日本語だけで書く。 */
export const TEAM_DEVICE_COPY: Record<
  TeamDeviceStatus,
  { heading: string; description: string }
> = {
  saving: {
    heading: "この端末の設定を保存しています",
    description: "少しお待ちください。",
  },
  on: {
    heading: "この端末をチームの端末として覚えました",
    description:
      "このブラウザからのアクセスは、利用分析で運営チームの分として除けます。ブラウザのデータを消したときや、別のブラウザ・端末では、もう一度このページを開いてください。",
  },
  off: {
    heading: "この端末をチームの端末から外しました",
    description:
      "このブラウザからのアクセスは、ふつうの利用として数えます。印を付けていた間のアクセスは、チームの分のままです。",
  },
  "not-measured": {
    heading: "この端末は計測していません",
    description:
      "この環境では利用分析を読み込まないか、このブラウザが送らない設定（Do Not Track など）です。何も変えていません。",
  },
};
