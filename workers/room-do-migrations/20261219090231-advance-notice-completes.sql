-- 完了（成果の公開）の予告（outcome:publish）。1 の予告は、時間が過ぎたら次のステップへ進まずに完了する。
ALTER TABLE advance_notice ADD COLUMN completes INTEGER NOT NULL DEFAULT 0;
