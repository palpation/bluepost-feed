// bluepost-feeder · ah-tick.js
// 跑在 GitHub Actions 上：电脑关着的时候，替我们每小时采一份外部拍卖行池的快照。
// 零依赖，Node 20 自带 fetch。
//
// 干什么：拉 https://wuxianwow.com/ah/data/v8 的联盟池，把每件货的最低价按北京整点存一份，
//         写进仓库 ah/ticks/YYYY-MM-DD.json = { "HH:00": { time, listings, prices:{id:min} } }，留 7 天。
// 同一小时已经记过就直接退出（所以半小时一轮的工作流里一小时只会写一份）。
const fs = require('fs');
const path = require('path');

const BASE = 'https://wuxianwow.com/ah/data/v8';
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'ah', 'ticks');
const KEEP_DAYS = 7;

const bjParts = (t) => {
  const iso = new Date((t + 8 * 3600) * 1000).toISOString();
  return { day: iso.slice(0, 10), hour: iso.slice(11, 13) };
};

async function getJson(u) {
  const r = await fetch(u, { headers: { 'User-Agent': 'ventureco-ah-tick' } });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u);
  return r.json();
}

async function main() {
  const houses = await getJson(BASE + '/houses.json');
  const house = (houses.houses || []).find((x) => x.key === 'pvp-alliance');
  if (!house || !house.time) throw new Error('houses.json 里没有可用的 pvp-alliance 快照');

  const { day: dayKey, hour } = bjParts(house.time);
  const slot = hour + ':00';
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, dayKey + '.json');
  const day = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

  if (day[slot]) {
    console.log('这一小时已经记过（' + dayKey + ' ' + slot + '），跳过');
    return;
  }

  const idx = await getJson(BASE + '/pvp-alliance/index.json');
  const prices = {};
  for (const it of idx.items || []) {
    if (!it || !it.id || !it.min || it.min <= 0) continue;
    prices[it.id] = it.min;
  }
  day[slot] = { v: 1, time: house.time, listings: house.listings, prices };
  fs.writeFileSync(file, JSON.stringify(day), 'utf8');
  console.log('记下 ' + dayKey + ' ' + slot + '（快照 ' + house.time + '，' + Object.keys(prices).length + ' 件货）');

  // 只留最近 7 天
  const keep = new Set();
  for (let i = 0; i < KEEP_DAYS; i++) {
    keep.add(new Date(Date.now() + 8 * 3600 * 1000 - i * 86400 * 1000).toISOString().slice(0, 10));
  }
  for (const f of fs.readdirSync(DIR)) {
    if (f.endsWith('.json') && !keep.has(f.slice(0, 10))) {
      fs.unlinkSync(path.join(DIR, f));
      console.log('清掉过期 ' + f);
    }
  }
}

main().catch((e) => {
  console.error('拍卖行采样失败：' + e.message);
  process.exit(1);
});
