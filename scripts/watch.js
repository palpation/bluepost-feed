// bluepost-feeder · 跑在 GitHub Actions 上的抓取端
// 目的：博士关掉电脑时，仍然有人在盯暴雪官方论坛的蓝帖。
// 零依赖，Node 20 自带 fetch。每次运行：拉 Kaivax 全部主题 → 合并进 feed/archive.jsonl → 写 feed/latest.json。
const fs = require('fs');
const path = require('path');

const BASE = 'https://us.forums.blizzard.com/en/wow';
const STAFF = ['Kaivax', 'Lore', 'Linxy'];
const FEED_DIR = path.join(__dirname, '..', 'feed');
const LATEST = path.join(FEED_DIR, 'latest.json');
const ARCHIVE = path.join(FEED_DIR, 'archive.jsonl');

const RULES = [
  { k: 'A', re: /craft|profession|material|reagent|recipe|consumable|alchemy|herb|potion|flask|elixir|enchant|leatherwork|tailor|blacksmith|engineering|gather|supply crate|writ/i },
  { k: 'B', re: /raid|loot|item level|itemlevel|drop|tier|set bonus|reputation|vendor|boss|dungeon/i },
  { k: 'C', re: /hotfix|adjust|update|patch|now live|incoming/i },
];

const bj = (iso) => {
  const t = Date.parse(iso);
  return isFinite(t) ? new Date(t + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '';
};

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'ventureco-bluepost-feeder' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

function stripHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
}

async function main() {
  const seen = new Map();
  for (const who of STAFF) {
    let j;
    try { j = await getJson(`${BASE}/search.json?q=${encodeURIComponent('@' + who + ' order:latest')}`); }
    catch (e) { console.error(`搜索 ${who} 失败：${e.message}`); continue; }
    for (const t of (j.topics || [])) {
      if (!t || !t.id || seen.has(t.id)) continue;
      seen.set(t.id, { id: t.id, title: t.title || '', slug: t.slug || '', created: t.created_at || '', by: who });
    }
  }
  if (!seen.size) throw new Error('官方论坛没返回任何帖子，接口可能变了');

  // 已有的归档
  const known = new Set();
  const lines = [];
  if (fs.existsSync(ARCHIVE)) {
    for (const line of fs.readFileSync(ARCHIVE, 'utf8').split('\n')) {
      const s = line.trim();
      if (!s) continue;
      lines.push(s);
      try { known.add(JSON.parse(s).id); } catch (e) { /* 坏行留在文件里，不阻塞 */ }
    }
  }

  const fresh = [...seen.values()].filter((t) => !known.has(t.id));
  for (const t of fresh) {
    let body = '';
    const titleHits = RULES.filter((r) => r.re.test(t.title)).map((r) => r.k);
    if (titleHits.length) {
      try {
        const j = await getJson(`${BASE}/t/${t.id}.json`);
        const p0 = j.post_stream && j.post_stream.posts && j.post_stream.posts[0];
        body = stripHtml(p0 && p0.cooked);
      } catch (e) { /* 正文抓不到就只留标题 */ }
    }
    const hit = [...new Set([...titleHits, ...RULES.filter((r) => r.re.test(body)).map((r) => r.k)])].sort()[0] || '';
    lines.push(JSON.stringify({
      id: t.id,
      title: t.title,
      url: `${BASE}/t/${t.slug}/${t.id}`,
      publishedUtc: t.created,
      publishedBj: bj(t.created),
      by: t.by,
      level: hit,
      teaser: body.slice(0, 500),
      caughtAtUtc: new Date().toISOString(),
    }));
    console.log(`新增 [${hit || '—'}] ${bj(t.created)} ${t.title}`);
  }

  const all = [...seen.values()]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, 40)
    .map((t) => {
      const titleHits = RULES.filter((r) => r.re.test(t.title)).map((r) => r.k);
      return { id: t.id, title: t.title, url: `${BASE}/t/${t.slug}/${t.id}`, publishedUtc: t.created, publishedBj: bj(t.created), by: t.by, level: titleHits[0] || '' };
    });

  fs.mkdirSync(FEED_DIR, { recursive: true });
  fs.writeFileSync(ARCHIVE, lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(LATEST, JSON.stringify({
    generatedAtUtc: new Date().toISOString(),
    generatedAtBj: bj(new Date().toISOString()),
    newThisRun: fresh.length,
    items: all,
  }, null, 1), 'utf8');

  console.log(`归档 ${lines.length} 条，本次新增 ${fresh.length} 条，latest 收录 ${all.length} 条`);
}

main().catch((e) => { console.error(e); process.exit(1); });
