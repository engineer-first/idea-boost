---
name: create-work-issue
description: 作業 Issue（Task・Bug・調査など）を新規起票する。Why 中心にまとめ、既知の親へ紐付け、任意の Estimate Hours を付ける。PBI の起票と既存 Issue の一括見積もりは扱わない。
---

# 作業Issueを起票する

[Issue運用](../../../docs/team/issues.md)と[Issue記述ルール](../../../docs/team/issue-writing.md)を読む。PBI を考える依頼は [pbi](../pbi/SKILL.md) へ渡す。

1. Why を中心に短くまとめ、分かっている How・作業完了条件だけ添える。How 未定で起票を止めない。親が既知なら指定し、未整理でも起票できる
2. [時間の目安](../../../docs/team/issues.md#作業issueの任意-estimate-hours)でなるべく見積もり、根拠を短く添える。材料が無ければ省く。時間のためだけに確認を待たない
3. JSON を一時ファイルへ書き、dry-run で本文を確かめる。起票を頼まれていれば実行し、相談だけなら草案を示す
4. URL を報告し、Type・親子関係・Project への自動追加を読み取りで確かめる。Project の状態と Milestone は自動運用に任せる

```json
{
  "title": "入力後も付箋を書き続けられるようにする",
  "why": "追加ボタンへ移動する操作で入力の流れが途切れる。",
  "issue_type": "Task",
  "how": "既存の付箋追加処理を利用する。詳細は実装時に検討する。",
  "completion": "付箋を追加した後、そのまま本文を書き始められる。",
  "parent_issue": 123,
  "estimate_hours": 2
}
```

必須は `title` と `why` だけ。`issue_type` は省略時 Task、`null` なら種類なし、PBI は指定不可。`estimate_hours` は正の数。値は例。

```bash
python3 .agents/skills/create-work-issue/scripts/create_work_issue.py /tmp/work-issue.json --dry-run
python3 .agents/skills/create-work-issue/scripts/create_work_issue.py /tmp/work-issue.json
```

作成結果が不明なら、GitHub で有無を確かめるまで再実行しない。見積もりは起票後に別処理で付き、`unconfirmed`（失敗か未確認）でも書き込みを再試行しない。既存 Issue への補充・ラベル移行・field 作成・権限拡大は行わない。
