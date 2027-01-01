// 招待コードの総当たりを遅くするため、招待コードからルームを解決する経路
// （照会・参加・参加先の準備・つないだ AI の参加）をアカウントごとに数える。
// 上限は wrangler の ratelimits（INVITE_CODE_RATE_LIMITER）で決める。
// Cloudflare の Rate Limiting は拠点ごとの概算で、厳密な上限ではない。
// binding の無い構成（PR Preview・検証）では数えない。
export async function limitInviteCodeAttempts(
  limiter: RateLimit | undefined,
  userId: string,
): Promise<Response | null> {
  if (!limiter) return null;
  const { success } = await limiter.limit({ key: userId });
  if (success) return null;
  return Response.json(
    {
      error: "招待コードの試行が多すぎます。1分ほど待ってからお試しください。",
      reason: "rate_limited",
    },
    { status: 429, headers: { "Cache-Control": "private, no-store" } },
  );
}
