import type { AppLocale } from "@/lib/i18n/locale";

type Row = readonly [string, string];

/**
 * 道具を探す人と AI が確かめに来る、Idea Boost の事実。解説の表はここから取り、同じ事実を食い違わせない。
 * 根拠：人数は RoomDO の定員、投票は workers/visibility.ts と DotVoteSticker（貼った人を配らない）。
 */
export const IDEA_BOOST_FACTS: Record<
  AppLocale,
  { price: Row; signUp: Row; people: Row; voting: Row; process: Row; time: Row }
> = {
  ja: {
    price: ["料金", "無料（現在、有料プランはない）"],
    signUp: [
      "アカウント登録",
      "不要。ルームを作る人も招待された人も、名前を入れるだけで使える",
    ],
    people: ["人数", "1ルーム20人まで"],
    voting: [
      "投票",
      "投票のステップではほかの人の票も票数も見えない。終わると票数だけが出て、誰が入れたかは出ない",
    ],
    process: [
      "進行",
      "書く・共有する・まとめる・投票する・決める、の手順とタイマーが入っている。進行役がいなくても進む",
    ],
    time: [
      "時間",
      "既定のタイマーは全ステップで合計84分。始める前に、ステップを外したり時間を変えたりできる",
    ],
  },
  en: {
    price: ["Price", "Free (no paid plans at the moment)"],
    signUp: [
      "Account",
      "Not needed. Whoever creates the room and everyone invited can enter just a name",
    ],
    people: ["People", "Up to 20 people in a room"],
    voting: [
      "Voting",
      "Votes and counts stay hidden during the voting step. Afterward only the counts appear, never who cast them",
    ],
    process: [
      "Facilitation",
      "Steps and timers for writing, sharing, grouping, voting, and deciding are built in, so no facilitator is needed",
    ],
    time: [
      "Time",
      "Default timers add up to 84 minutes. Before you start, you can remove steps or change their length",
    ],
  },
};
