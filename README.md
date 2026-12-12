# bluepost-feeder

暴雪官方论坛蓝帖的云端抓取端，跑在 GitHub Actions 上，每 30 分钟一次。

存在的理由：Cola 的定时任务绑定在博士那台电脑上，应用没开、机器关机就不执行。这台机器不关，盯蓝帖这件事就不会断档。

## 产物

- `feed/latest.json` — 最近 40 条官方帖的索引，含等级判定（A 制作/材料，B 团本/装备，C 其它）。
- `feed/archive.jsonl` — 全部抓过的帖子，一行一条，含正文前 500 字与抓取时刻。只增不改。

## 本机怎么用

`I:\cola deliver\ahindex\tools\bluepost-watch.js` 每次运行会先读 `feed/latest.json`，把关机期间抓到、本地还没见过的帖子补进结果，标成「关机期间」。

## 注意

- 只搜 `@Kaivax` 等官方账号发的主题，不扫玩家帖。
- 仓库公开：内容只有官方蓝帖标题与摘要，不含任何本地数据。
- Actions 的 cron 有 5~20 分钟延迟，属于平台正常行为。
