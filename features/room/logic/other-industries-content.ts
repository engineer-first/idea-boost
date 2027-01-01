/**
 * 「ほかの業界の工夫を見る」で選ぶ業界と、その事実。文言は messages の app.otherIndustries に置く。
 * 出すのは、やっている所の公式のページなどで確かめた事実だけ。足す・直すときは、下に出典を書く。
 *
 * - sushi f1 https://kyodonewsprwire.jp/release/202112154998
 * - sushi f2 https://www.kurasushi.co.jp/quality/comfotable.php
 * - sushi f3 https://apps.apple.com/jp/app/sushiro/id551682016
 * - themePark f1 https://www.tokyodisneyresort.jp/tdrblog/detail/210909/
 * - themePark f2 https://www.usj.co.jp/web/ja/jp/tickets/guide/expresspass
 * - rpg f1 https://www.finalfantasyxiv.com/beginner/column/page03.html
 * - rpg f2 https://jp.finalfantasyxiv.com/uiguide/know/know-action/action_how_to.html
 * - rpg f3 https://jp.finalfantasyxiv.com/jobguide/battle/
 * - airport f1 https://www.ana.co.jp/ja/jp/guide/boarding/dom_info/
 * - airport f2 https://www.ana.co.jp/ja/jp/guide/boarding-procedures/checkin/online-checkin/
 * - airport f3 https://www.ana.co.jp/ja/jp/domestic/theme/before-your-travel/
 * - library f1 https://www.city.sapporo.jp/toshokan/info/henkyaku.html
 * - library f2・f3 https://www.city.yokohama.lg.jp/kurashi/kyodo-manabi/library/guide/riyo-yoyaku.html
 * - pharmacy f1 https://www.ainj.co.jp/app/
 * - pharmacy f2 https://www.hosp.keio.ac.jp/st/patient-support/dept/pharmacy_202207.pdf
 * - pharmacy f3 https://www.mhlw.go.jp/shingi/2007/07/dl/s0706-2f_0005.pdf
 */
export const OTHER_INDUSTRIES = [
  { id: "sushi", facts: ["f1", "f2", "f3"] },
  { id: "themePark", facts: ["f1", "f2"] },
  { id: "rpg", facts: ["f1", "f2", "f3"] },
  { id: "airport", facts: ["f1", "f2", "f3"] },
  { id: "library", facts: ["f1", "f2", "f3"] },
  { id: "pharmacy", facts: ["f1", "f2", "f3"] },
] as const;
export type OtherIndustry = (typeof OTHER_INDUSTRIES)[number]["id"];
