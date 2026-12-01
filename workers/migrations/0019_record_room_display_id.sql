-- 削除の記録と運営の閲覧記録に、共有成果の一覧・詳細と同じ表示 ID（RoomDO の
-- shared_outcome_identity.display_id の写し）を足す。管理者が一覧で見たルームと
-- 記録の行を照らし合わせるため。ルーム名や内容は持たない。
-- 列の追加だけ。前からの行は NULL のままで、画面は内部の ID を出す。
-- ロールバックは列を使わないコードに戻せばよく、列は残してもほかに影響しない。
ALTER TABLE data_deletion_records ADD COLUMN room_display_id TEXT;
ALTER TABLE operator_audit_log ADD COLUMN room_display_id TEXT;
