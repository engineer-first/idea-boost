import { useEffect, useState } from "react";

// 残り時間を描くための今の時刻。計っている間だけ、決めた間隔で進める。
export function useRunningNow(
  running: boolean,
  getNow: () => number,
  intervalMs: number,
): number {
  const [now, setNow] = useState(getNow);
  // 計っていない間の now は古い。描いた後に直すと、始めた直後の 1 コマに長い残り時間が出るので、描く前に直す。
  const [wasRunning, setWasRunning] = useState(running);
  if (wasRunning !== running) {
    setWasRunning(running);
    setNow(getNow());
  }
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(getNow()), intervalMs);
    return () => window.clearInterval(id);
  }, [running, getNow, intervalMs]);
  return now;
}
