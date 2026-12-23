---
name: contract-change
description: contracts/（WS プロトコル・REST・セッションの zod 境界スキーマ）の形を変えるときの、否定系テスト先行の手順。
argument-hint: <変更内容>
---

# コントラクトファースト変更

`contracts/` が境界の真実。実装から先に変えると、クライアントとサーバーの不整合が実行時まで見つからないので、次の順で進める。

1. **境界と振る舞いを決める。** 上限（文字数・座標範囲・要素数）は contracts の定数にする。クライアントに書き換えさせたくないフィールド（authorId / roomId など）はメッセージに含めず、形で塞ぐ
2. **否定系テストを先に書き、red を確かめる。** 非メンバー・非 author・未認証が「できない」ことを `workers/` の spec に書く。可視性なら `workers/visibility.spec.ts` のテーブルに行を足す
3. **`contracts/` → サーバー → クライアントの順に変える。** 可視性の判定は `visibleTo()` に集約し、迂回する送信経路を作らない。両側が同じ contracts を import し、形のコピーを作らない
4. **`npm run test` と `npm run test:workers` を green にし、PR の前に `authz-security-reviewer` エージェントのレビューを通す**
