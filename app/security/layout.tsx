// このページは日本語だけで書く。文書全体の lang はブラウザの言語に合わせるため、
// 英語として読み上げないよう、この範囲だけ日本語と示す。
export default function SecurityLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div lang="ja" className="contents">
      {children}
    </div>
  );
}
