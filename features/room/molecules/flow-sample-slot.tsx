// 流れを組み立てる画面の、盤面の見本の置き場所。組み立ての欄（RoomSetupBuilder）が、広い画面の間だけ
// 選んだステップの見本をここへ描く。大きさは置いた側が決める。

export const FLOW_SAMPLE_SLOT_ID = "flow-sample-slot";

export function FlowSampleSlot({ className }: { className?: string }) {
  return <div id={FLOW_SAMPLE_SLOT_ID} className={className} />;
}
