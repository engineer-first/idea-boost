-- 続きのキャンバスの PRD の札の幅。角を引いて変える。NULL は変えていない札（決まった幅で出す）。
ALTER TABLE continuation_prd_card ADD COLUMN width REAL;
