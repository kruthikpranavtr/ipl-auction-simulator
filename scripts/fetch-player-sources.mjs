// Builds scripts/data/ipl2025-sources.json: a reproducible snapshot of public, licensed sources for the
// player dataset. Run manually (needs internet); the app and seeding never call these APIs.
//
//   node scripts/fetch-player-sources.mjs
//
// Sources (all via official Wikimedia APIs, no scraping of HTML pages):
//   - English Wikipedia "2025 <team> season" articles: squad tables (name, nationality, batting/bowling
//     style, 2025 salary, notes), which cite the ESPNcricinfo IPL 2025 squad lists. Text: CC BY-SA 4.0.
//   - Wikipedia player articles: the infobox "role" field (batter / bowler / all-rounder / wicket-keeper).
//   - Wikidata: "image" (P18), plus "position played on team" (P413) where present. Data: CC0.
//   - Wikimedia Commons: image file licence and author, so every photo is shown with attribution.
// Only images under a free licence (CC BY / CC BY-SA / CC0 / public domain / GODL-India) are kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'data', 'ipl2025-sources.json');
const UA = 'ipl-auction-simulator/1.0 (open-source student project; local development script)';

export const TEAM_PAGES = {
  CSK: '2025 Chennai Super Kings season',
  MI: '2025 Mumbai Indians season',
  RCB: '2025 Royal Challengers Bengaluru season',
  KKR: '2025 Kolkata Knight Riders season',
  SRH: '2025 Sunrisers Hyderabad season',
  RR: '2025 Rajasthan Royals season',
  GT: '2025 Gujarat Titans season',
  LSG: '2025 Lucknow Super Giants season',
  DC: '2025 Delhi Capitals season',
  PBKS: '2025 Punjab Kings season',
};

const COUNTRY = {
  IND: 'India', AUS: 'Australia', ENG: 'England', SA: 'South Africa', RSA: 'South Africa', NZ: 'New Zealand',
  WI: 'West Indies', WIN: 'West Indies', SL: 'Sri Lanka', AFG: 'Afghanistan', BAN: 'Bangladesh', ZIM: 'Zimbabwe', IRE: 'Ireland',
  NED: 'Netherlands', SCO: 'Scotland', USA: 'United States', NEP: 'Nepal', PAK: 'Pakistan',
};

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
// Polite client: one request at a time, a pause between requests, and back-off on 429/5xx.
async function get(url, tries = 6) {
  for (let i = 0; ; i++) {
    await sleep(1200);
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (r.ok) return r.json();
    if (i >= tries || ![429, 500, 502, 503, 504].includes(r.status)) throw new Error(`${r.status} ${url}`);
    const wait = Number(r.headers.get('retry-after')) * 1000 || 5000 * 2 ** i;
    console.log(`  ${r.status}, retrying in ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
}
const wp = (params) => get(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`);
const wd = (params) => get(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`);
const commons = (params) => get(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`);
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Strip wiki markup from a table cell. */
function clean(cell) {
  return cell
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/\{\{efn[\s\S]*?\}\}/g, '')
    .replace(/\{\{(?:N\/A|n\/a|NA)\}\}/g, '')
    .replace(/\{\{dagger\}\}/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\|\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function salaryLakhs(cell) {
  const m = cell.match(/INRConvert\|([\d.]+)\|(c|l)/i);
  if (!m) return null;
  return Math.round(Number(m[1]) * (m[2].toLowerCase() === 'c' ? 100 : 1));
}

function parseSquad(wikitext, team) {
  const start = wikitext.search(/==\s*Squad\s*==/i);
  if (start < 0) throw new Error(`${team}: no Squad section`);
  const section = wikitext.slice(start, wikitext.indexOf('\n==', start + 10) > 0 ? wikitext.indexOf('\n==', start + 10) : undefined);
  const table = section.slice(section.indexOf('{|'), section.indexOf('|}') + 2);
  const rows = table.split(/\n\|-/).slice(1);
  const out = [];
  for (const row of rows) {
    const line = row.replace(/^\s*\n?\|\s*/, '');
    const cells = line.split('||');
    if (cells.length < 6) continue;
    const nameCell = cells[1];
    const link = nameCell.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    if (!link) continue;
    const nat = cells[2].match(/\{\{\s*cr\|([A-Z]+)/i);
    out.push({
      team,
      name: (link[2] || link[1]).trim(),
      article: link[1].trim(),
      capped: /'''\s*\[\[/.test(nameCell),
      nationality: nat ? COUNTRY[nat[1].toUpperCase()] || nat[1] : clean(cells[2]),
      battingStyle: clean(cells[4]),
      bowlingStyle: clean(cells[5]),
      salaryLakhs: salaryLakhs(cells[6] || ''),
      notes: clean(cells.slice(7).join(' ')),
      withdrawn: /dagger/i.test(row) || /withdr/i.test(clean(cells.slice(7).join(' '))),
    });
  }
  return out;
}

// Free licences accepted on Commons. GODL-India = Government Open Data License - India (attribution required).
const FREE = /^(cc[ -]by(-sa)?[ -][\d.]+|cc0|cc[ -]by(-sa)?|public domain|pd|godl-india)/i;

async function main() {
  const squads = [];
  const pages = {};
  for (const [team, title] of Object.entries(TEAM_PAGES)) {
    const d = await wp({ action: 'parse', page: title, prop: 'wikitext|revid', redirects: '1' });
    pages[team] = { title: d.parse.title, revid: d.parse.revid, url: `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(d.parse.title.replace(/ /g, '_'))}&oldid=${d.parse.revid}` };
    const rows = parseSquad(d.parse.wikitext, team);
    console.log(`${team}: ${rows.length} squad rows (rev ${d.parse.revid})`);
    squads.push(...rows);
  }

  // Article title -> Wikidata item.
  const qByTitle = {};
  const resolved = {};
  for (const batch of chunks([...new Set(squads.map((s) => s.article))], 50)) {
    const d = await wp({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: batch.join('|') });
    const redirect = Object.fromEntries([...(d.query.normalized || []), ...(d.query.redirects || [])].map((r) => [r.from, r.to]));
    const byTitle = Object.fromEntries(d.query.pages.map((p) => [p.title, p.pageprops?.wikibase_item || null]));
    for (const t of batch) {
      let x = t;
      for (let i = 0; i < 3 && redirect[x]; i++) x = redirect[x];
      qByTitle[t] = byTitle[x] || null;
      resolved[t] = x;
    }
  }

  // Playing role from each player's Wikipedia infobox ("| role = Wicket-keeper-batter" etc.).
  const roleByTitle = {};
  for (const batch of chunks([...new Set(Object.values(resolved))], 50)) {
    const d = await wp({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') });
    for (const p of d.query.pages) {
      const text = p.revisions?.[0]?.slots?.main?.content || '';
      const m = text.match(/\|\s*role\s*=\s*([^\n|]*)/i);
      roleByTitle[p.title] = m ? clean(m[1]) : '';
    }
  }

  // Wikidata claims: occupation check, position played (role), image.
  const qids = [...new Set(Object.values(qByTitle).filter(Boolean))];
  const entities = {};
  for (const batch of chunks(qids, 50)) {
    const d = await wd({ action: 'wbgetentities', ids: batch.join('|'), props: 'claims|labels', languages: 'en' });
    Object.assign(entities, d.entities);
  }
  const claimIds = (e, p) => (e?.claims?.[p] || []).filter((c) => c.rank !== 'deprecated').map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
  const positionIds = [...new Set(qids.flatMap((q) => claimIds(entities[q], 'P413').map((v) => v.id)))];
  const labels = {};
  for (const batch of chunks(positionIds, 50)) {
    const d = await wd({ action: 'wbgetentities', ids: batch.join('|'), props: 'labels', languages: 'en' });
    for (const [id, e] of Object.entries(d.entities)) labels[id] = e.labels?.en?.value || id;
  }

  // Commons licence + author for each image.
  const files = [...new Set(qids.map((q) => claimIds(entities[q], 'P18')[0]).filter(Boolean))];
  const images = {};
  for (const batch of chunks(files, 50)) {
    const d = await commons({ action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '360', iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl', titles: batch.map((f) => `File:${f}`).join('|') });
    const norm = Object.fromEntries((d.query.normalized || []).map((r) => [r.to, r.from]));
    for (const p of d.query.pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const meta = ii.extmetadata || {};
      const file = (norm[p.title] || p.title).replace(/^File:/, '');
      images[file] = {
        thumbUrl: ii.thumburl,
        pageUrl: ii.descriptionurl,
        license: meta.LicenseShortName?.value || '',
        licenseUrl: meta.LicenseUrl?.value || '',
        artist: clean((meta.Artist?.value || '').replace(/<[^>]+>/g, '')),
      };
    }
  }

  const players = squads.map((s) => {
    const qid = qByTitle[s.article];
    const e = entities[qid];
    const file = claimIds(e, 'P18')[0] || null;
    const img = file ? images[file.replace(/_/g, ' ')] || images[file] : null;
    return {
      ...s,
      wikidata: qid,
      infoboxRole: roleByTitle[resolved[s.article]] || '',
      positions: claimIds(e, 'P413').map((v) => labels[v.id] || v.id),
      image: img && FREE.test(img.license) ? { file, ...img } : null,
      imageRejected: img && !FREE.test(img.license) ? img.license || 'unknown licence' : undefined,
    };
  });

  const snapshot = {
    generatedAt: new Date().toISOString(),
    season: 2025,
    sources: {
      squads: 'English Wikipedia 2025 IPL team season articles (squad tables citing ESPNcricinfo IPL 2025 squads), CC BY-SA 4.0',
      roles: "Wikipedia player article infobox 'role' field (CC BY-SA 4.0); Wikidata P413 recorded where present",
      images: 'Wikimedia Commons via Wikidata P18; free licences only, author and licence stored per image',
    },
    pages,
    players,
  };
  fs.writeFileSync(OUT, `${JSON.stringify(snapshot, null, 1)}\n`);
  const withImg = players.filter((p) => p.image).length;
  console.log(`players ${players.length}, wikidata ${players.filter((p) => p.wikidata).length}, with infobox role ${players.filter((p) => p.infoboxRole).length}, free images ${withImg}, rejected images ${players.filter((p) => p.imageRejected).length}`);
  console.log(`wrote ${path.relative(process.cwd(), OUT)}`);
}

await main();
