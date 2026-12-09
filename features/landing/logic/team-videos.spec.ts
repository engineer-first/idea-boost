// 解説に載せる動画は、運営チームのチャンネルの動画の一覧 1 か所から引く。
import { describe, expect, it } from "vitest";
import { EN_GUIDES, GUIDES } from "./guide-content";
import {
  GUIDE_VIDEOS,
  getGuideVideos,
  getIndexVideos,
  TEAM_VIDEOS,
  videoEmbedUrl,
  videoThumbnailUrl,
  videoWatchUrl,
} from "./team-videos";

describe("動画の一覧", () => {
  it("YouTube の動画 ID・公開日時・長さの形で持ち、同じ動画を重ねない", () => {
    const ids = TEAM_VIDEOS.map((video) => video.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const video of TEAM_VIDEOS) {
      expect(video.id).toMatch(/^[A-Za-z0-9_-]{11}$/);
      expect(video.uploadDate).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/,
      );
      expect(video.duration).toMatch(/^PT(\d+M)?\d+S$/);
      expect(video.title.length).toBeGreaterThan(0);
      expect(video.description.length).toBeGreaterThan(0);
    }
  });

  it("説明に外部の記事へのリンクやクレジットを写さない", () => {
    for (const video of TEAM_VIDEOS)
      expect(video.description).not.toMatch(/https?:|note|VOICEVOX|立ち絵|#/);
  });

  it("解説ごとの対応は、公開している日本語の解説と一覧にある動画だけを指す", () => {
    const slugs = new Set(GUIDES.map((guide) => guide.slug));
    for (const [slug, ids] of Object.entries(GUIDE_VIDEOS)) {
      expect(slugs.has(slug)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect(getGuideVideos(slug).map((video) => video.id)).toEqual(ids);
    }
  });

  it("載せる動画が無い解説は空にする", () => {
    expect(getGuideVideos("no-such-guide")).toEqual([]);
  });

  it("対応は日本語の解説の slug で持ち、英語版は同じ slug で引く", () => {
    const jaSlugs = new Set(GUIDES.map((guide) => guide.slug));
    for (const guide of EN_GUIDES)
      if (!jaSlugs.has(guide.slug))
        expect(GUIDE_VIDEOS[guide.slug]).toBeUndefined();
  });
});

describe("一覧ページに並べる動画", () => {
  it("解説動画はすべて、Shorts は新しいものから 8 本までを並べる", () => {
    const { videos, shorts } = getIndexVideos();
    expect(videos.map((video) => video.id).sort()).toEqual(
      TEAM_VIDEOS.filter((video) => video.format === "video")
        .map((video) => video.id)
        .sort(),
    );
    expect(shorts.length).toBeLessThanOrEqual(8);
    expect(shorts.every((video) => video.format === "short")).toBe(true);
    const dates = [...videos, ...shorts].map((video) => video.uploadDate);
    expect(dates.slice(0, videos.length)).toEqual(
      [...dates.slice(0, videos.length)].sort().reverse(),
    );
    expect(dates.slice(videos.length)).toEqual(
      [...dates.slice(videos.length)].sort().reverse(),
    );
  });
});

describe("動画の URL", () => {
  const short = TEAM_VIDEOS.find((video) => video.format === "short");
  const long = TEAM_VIDEOS.find((video) => video.format === "video");
  if (!short || !long) throw new Error("Shorts と解説動画の両方が要る");

  it("Shorts は Shorts の画面で、解説動画は通常の画面で開く", () => {
    expect(videoWatchUrl(short)).toBe(
      `https://www.youtube.com/shorts/${short.id}`,
    );
    expect(videoWatchUrl(long)).toBe(
      `https://www.youtube.com/watch?v=${long.id}`,
    );
  });

  it("その場の再生は Cookie を置かない埋め込みで、サムネイルは YouTube の画像を使う", () => {
    expect(videoEmbedUrl(short)).toBe(
      `https://www.youtube-nocookie.com/embed/${short.id}`,
    );
    expect(videoThumbnailUrl(short)).toBe(
      `https://i.ytimg.com/vi/${short.id}/hqdefault.jpg`,
    );
  });
});
