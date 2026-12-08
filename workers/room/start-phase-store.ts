import {
  DEFAULT_START_PHASE,
  type StartPhase,
  StartPhaseSchema,
} from "../../contracts/start-phase";

// 始めるフェーズの行が無いルーム（作ったばかり・旧ルーム）は課題から始める。
// 表が受けても契約が受けない値（2）は、課題から始めるものとして読む。
export function getStartPhase(sql: SqlStorage): StartPhase {
  const row = sql
    .exec("SELECT phase FROM start_phase WHERE id = 1")
    .toArray()[0];
  const parsed = StartPhaseSchema.safeParse(row?.phase);
  return parsed.success ? parsed.data : DEFAULT_START_PHASE;
}
