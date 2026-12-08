/**
 * Artists with guide pages. MBIDs were resolved with
 * scripts/content/resolve-artists.ts and checked by hand (e.g. the top
 * search hit for "LiSA" is Lisa Stansfield). Names are what readers of each
 * language search for.
 */
export interface GuideArtist {
  slug: string;
  mbid: string;
  /** The artist's name in MusicBrainz (used for search links into the tool). */
  mbName: string;
  names: { en: string; ja: string; "zh-TW": string };
}

export const GUIDE_ARTISTS: GuideArtist[] = [
  { slug: "utada-hikaru", mbid: "b539e453-c4fe-47e3-8a07-8517eac74429", mbName: "宇多田ヒカル", names: { en: "Hikaru Utada", ja: "宇多田ヒカル", "zh-TW": "宇多田光" } },
  { slug: "kenshi-yonezu", mbid: "09d4a85c-4916-4b4e-bc96-c4cfcf371046", mbName: "米津玄師", names: { en: "Kenshi Yonezu", ja: "米津玄師", "zh-TW": "米津玄師" } },
  { slug: "yoasobi", mbid: "df6c619f-4334-43e2-8b6a-4a32af1e4f85", mbName: "YOASOBI", names: { en: "YOASOBI", ja: "YOASOBI", "zh-TW": "YOASOBI" } },
  { slug: "official-hige-dandism", mbid: "6dddd7a2-5583-49d0-a8b2-9ee46d04f27e", mbName: "Official髭男dism", names: { en: "Official Hige Dandism", ja: "Official髭男dism", "zh-TW": "Official髭男dism" } },
  { slug: "king-gnu", mbid: "338f5d97-3133-4bf8-a58e-068ff9b5405d", mbName: "King Gnu", names: { en: "King Gnu", ja: "King Gnu", "zh-TW": "King Gnu" } },
  { slug: "mrs-green-apple", mbid: "9ce674b7-5180-41f7-9ac2-95dc0d8a0ed2", mbName: "Mrs. GREEN APPLE", names: { en: "Mrs. GREEN APPLE", ja: "Mrs. GREEN APPLE", "zh-TW": "Mrs. GREEN APPLE" } },
  { slug: "back-number", mbid: "f35bfbe2-d30e-402c-9ac1-fa5f90b72ec2", mbName: "back number", names: { en: "back number", ja: "back number", "zh-TW": "back number" } },
  { slug: "aimyon", mbid: "908d9ac2-5187-4b9e-b281-601c6afb0791", mbName: "あいみょん", names: { en: "Aimyon", ja: "あいみょん", "zh-TW": "あいみょん（Aimyon）" } },
  { slug: "aimer", mbid: "9388cee2-7d57-4598-905f-106019b267d3", mbName: "Aimer", names: { en: "Aimer", ja: "Aimer", "zh-TW": "Aimer" } },
  { slug: "lisa", mbid: "85d76093-9865-4605-97fa-8c910929d366", mbName: "LiSA", names: { en: "LiSA", ja: "LiSA", "zh-TW": "LiSA" } },
  { slug: "hiroyuki-sawano", mbid: "60d2ea34-1912-425f-bf9c-fc544e4448cd", mbName: "澤野弘之", names: { en: "Hiroyuki Sawano", ja: "澤野弘之", "zh-TW": "澤野弘之" } },
  { slug: "perfume", mbid: "486067ad-56d6-48b5-957b-d6cfe3e1af73", mbName: "Perfume", names: { en: "Perfume", ja: "Perfume", "zh-TW": "Perfume" } },
  { slug: "sheena-ringo", mbid: "9e414497-23b7-4ab7-9ec6-8ea9864c9e87", mbName: "椎名林檎", names: { en: "Sheena Ringo", ja: "椎名林檎", "zh-TW": "椎名林檎" } },
  { slug: "spitz", mbid: "0550993e-ddec-468e-b05f-da81bf6f7694", mbName: "スピッツ", names: { en: "Spitz", ja: "スピッツ", "zh-TW": "Spitz（スピッツ）" } },
  { slug: "mr-children", mbid: "27f0af0e-4d1f-4808-a58b-090e400dcc43", mbName: "Mr.Children", names: { en: "Mr.Children", ja: "Mr.Children", "zh-TW": "Mr.Children" } },
  { slug: "southern-all-stars", mbid: "24d9e513-c215-4901-87ee-b66aa769ab9d", mbName: "サザンオールスターズ", names: { en: "Southern All Stars", ja: "サザンオールスターズ", "zh-TW": "南方之星" } },
  { slug: "tatsuro-yamashita", mbid: "ad62391d-ab7e-4ac9-9ce8-3704bc6746bb", mbName: "山下達郎", names: { en: "Tatsuro Yamashita", ja: "山下達郎", "zh-TW": "山下達郎" } },
  { slug: "mariya-takeuchi", mbid: "02bdc7ec-d102-4698-85e2-789a42d40b9c", mbName: "竹内まりや", names: { en: "Mariya Takeuchi", ja: "竹内まりや", "zh-TW": "竹內瑪莉亞" } },
  { slug: "jay-chou", mbid: "a223958d-5c56-4b2c-a30a-87e357bc121b", mbName: "周杰倫", names: { en: "Jay Chou", ja: "ジェイ・チョウ（周杰倫）", "zh-TW": "周杰倫" } },
  { slug: "mayday", mbid: "e73ed332-bbde-4d69-87a9-250627ae0e29", mbName: "五月天", names: { en: "Mayday", ja: "Mayday（五月天）", "zh-TW": "五月天" } },
  { slug: "jolin-tsai", mbid: "3033ce2b-2fb2-408e-8c5a-aea48592d7bc", mbName: "蔡依林", names: { en: "Jolin Tsai", ja: "ジョリン・ツァイ（蔡依林）", "zh-TW": "蔡依林" } },
  { slug: "jj-lin", mbid: "e5d8c705-8ea4-4820-b11d-fbf580d85ce4", mbName: "林俊傑", names: { en: "JJ Lin", ja: "JJ・リン（林俊傑）", "zh-TW": "林俊傑" } },
  { slug: "stefanie-sun", mbid: "ff0ecbbe-34b0-49c7-a36d-81a47700ac13", mbName: "孙燕姿", names: { en: "Stefanie Sun", ja: "ステファニー・スン（孫燕姿）", "zh-TW": "孫燕姿" } },
  { slug: "eason-chan", mbid: "86119d30-d930-4e65-a97a-e31e22388166", mbName: "陳奕迅", names: { en: "Eason Chan", ja: "イーソン・チャン（陳奕迅）", "zh-TW": "陳奕迅" } },
  { slug: "radiohead", mbid: "a74b1b7f-71a5-4011-9441-d0b5e4122711", mbName: "Radiohead", names: { en: "Radiohead", ja: "レディオヘッド", "zh-TW": "電台司令（Radiohead）" } },
  { slug: "daft-punk", mbid: "056e4f3e-d505-4dad-8ec1-d04f521cbb56", mbName: "Daft Punk", names: { en: "Daft Punk", ja: "ダフト・パンク", "zh-TW": "傻瓜龐克（Daft Punk）" } },
  { slug: "taylor-swift", mbid: "20244d07-534f-4eff-b4d4-930878889970", mbName: "Taylor Swift", names: { en: "Taylor Swift", ja: "テイラー・スウィフト", "zh-TW": "泰勒絲" } },
  { slug: "queen", mbid: "0383dadf-2a4e-4d10-a46a-e9e041da8eb3", mbName: "Queen", names: { en: "Queen", ja: "クイーン", "zh-TW": "皇后合唱團（Queen）" } },
];
