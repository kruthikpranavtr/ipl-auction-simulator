// Daily data update (.github/workflows/daily-data.yml). Needs internet, no packages.
//
//   node scripts/update-data.mjs              player news and missing photos
//   node scripts/update-data.mjs --no-photos  player news only
//
// Source: English Wikipedia, "List of 2027 Indian Premier League personnel changes" (CC BY-SA 4.0), through the
// official API. Writes data/live-2027.json: who is out and who replaced them.
// Photos: the lead image of the player's own Wikipedia article, only when Wikimedia Commons lists it under a free
// licence. Author and licence are stored with every photo. Photos that are already in player-photos.json stay.
// The auction-day files (players-ipl2027.csv, auction-2027.json) never change, so the Mini Auction stays the same.
// They follow iplt20.com: the Wikipedia page has had wrong teams and prices for sold players, so those are not read.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const DATA = new URL('./data/', import.meta.url);
const PAGE = 'List of 2027 Indian Premier League personnel changes';
const UA = 'ipl-auction-simulator/1.0 (https://github.com/kruthikpranavtr/ipl-auction-simulator)';
const TEAMS = {
  'Chennai Super Kings': 'CSK', 'Mumbai Indians': 'MI', 'Royal Challengers Bengaluru': 'RCB', 'Kolkata Knight Riders': 'KKR', 'Sunrisers Hyderabad': 'SRH',
  'Rajasthan Royals': 'RR', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG', 'Delhi Capitals': 'DC', 'Punjab Kings': 'PBKS',
};
const COUNTRY = { IND: 'India', AUS: 'Australia', ENG: 'England', SA: 'South Africa', RSA: 'South Africa', NZ: 'New Zealand', WI: 'West Indies', WIN: 'West Indies', SL: 'Sri Lanka', AFG: 'Afghanistan', BAN: 'Bangladesh', ZIM: 'Zimbabwe', IRE: 'Ireland', NED: 'Netherlands', SCO: 'Scotland', USA: 'United States', NEP: 'Nepal' };
const FREE = /^(cc[ -]?by([ -]sa)?([ -][\d.]+)?|cc0|public domain|pd|godl-india)/i;

// ---------- reading the wiki page ----------
export const key = (s) => s.normalize('NFKD').replace(/[^\p{L} -]/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The first player in a table cell: { name, article }. {{sortname|First|Last|dab=...}}, {{sortname|First|Last|Article}} or [[Article|Name]]. */
export function playerIn(cell) {
  const t = cell.match(/\{\{\s*sortname\s*\|([^{}]*)\}\}/i);
  if (t) {
    const parts = t[1].split('|').map((x) => x.trim());
    const plain = parts.filter((x) => !x.includes('='));
    const named = Object.fromEntries(parts.filter((x) => x.includes('=')).map((x) => x.split('=').map((y) => y.trim())));
    const name = `${plain[0]} ${plain[1] || ''}`.trim();
    return { name, article: named.nolink ? null : plain[2] || (named.dab ? `${name} (${named.dab})` : name) };
  }
  const l = cell.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  return l ? { name: (l[2] || l[1]).trim(), article: l[1].trim() } : null;
}
export function lakhs(cell) {
  const m = cell.match(/INR\s?Convert\s*\|\s*([\d.,]+)\s*\|\s*(c|l)/i);
  return m ? Math.round(Number(m[1].replace(/,/g, '')) * (m[2].toLowerCase() === 'c' ? 100 : 1)) : null;
}
const teamIn = (cell) => TEAMS[cell.match(/\[\[([^\]|]+)/)?.[1].trim()] || null;
const text = (cell) => cell.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]*>/g, ' ').replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim();

/** Wiki table -> rows of raw cells, with rowspan and colspan filled in. */
export function rowsOf(table) {
  const open = []; // open[column] = { left, cell }
  return table.replace(/\n\|\}[\s\S]*$/, '').split(/\n\|-[^\n]*/).slice(1).map((chunk) => {
    const cells = chunk.split(/\n(?=[|!])/).flatMap((line) => {
      const s = line.trim();
      if (!/^[|!]/.test(s)) return [];
      return s.slice(1).split(/\|\||!!/);
    });
    const row = [];
    const fill = () => { while (open[row.length]?.left > 0) { open[row.length].left -= 1; row.push(open[row.length].cell); } };
    for (const raw of cells) {
      fill();
      const attrs = raw.match(/^\s*((?:(?:scope|rowspan|colspan|style|class|align)\s*=\s*(?:"[^"]*"|\w+)\s*)+)(\|)?/i);
      const cell = attrs ? raw.slice(attrs[0].length) : raw;
      const span = (n) => Number(attrs?.[1].match(new RegExp(`${n}\\s*=\\s*"?(\\d+)`, 'i'))?.[1] || 1);
      for (let i = span('colspan'); i > 0; i--) { open[row.length] = { left: span('rowspan') - 1, cell }; row.push(cell); }
    }
    fill();
    return row;
  }).filter((r) => r.length);
}
const section = (wiki, title) => {
  const m = wiki.match(new RegExp(`\\n(=+)\\s*${title}\\s*\\1`));
  if (!m) throw new Error(`The page has no "${title}" section`);
  const rest = wiki.slice(m.index + m[0].length);
  const end = rest.search(new RegExp(`\\n={1,${m[1].length}}[^=]`));
  return end < 0 ? rest : rest.slice(0, end);
};
const tablesOf = (part) => part.split(/\n(?=\{\|)/).filter((t) => t.startsWith('{|'));

export function readChanges(wiki) {
  const retained = tablesOf(section(wiki, 'Retained players')).flatMap((t) => {
    const team = Object.keys(TEAMS).find((n) => t.slice(0, t.indexOf('\n|-')).includes(n));
    return team ? rowsOf(t).map((r) => ({ ...playerIn(r[1] || ''), team: TEAMS[team], price: lakhs(r[3] || '') })).filter((p) => p.name) : [];
  });
  const sold = tablesOf(section(wiki, 'Sold players')).flatMap((t) => rowsOf(t).map((r) => playerIn(r[1] || '')).filter(Boolean));
  const withdrawn = tablesOf(section(wiki, 'Withdrawn players')).flatMap((t) => rowsOf(t).map((r) => {
    const other = playerIn(r[5] || '');
    return { ...playerIn(r[0] || ''), team: teamIn(r[1] || ''), reason: text(r[3] || ''), date: text(r[4] || ''), replacement: other && { ...other, price: lakhs(r[6] || ''), date: text(r[7] || '') } };
  }).filter((p) => p.name && p.team));
  return { retained, sold, withdrawn };
}
/** A half-edited or vandalised page must not reach the site. */
export function check({ retained, sold, withdrawn }) {
  for (const [name, code] of Object.entries(TEAMS)) if (retained.filter((p) => p.team === code).length < 12) throw new Error(`${name}: too few retained players on the page`);
  if (sold.length < 60) throw new Error(`Only ${sold.length} sold players on the page`);
  if (withdrawn.length > 60) throw new Error(`${withdrawn.length} withdrawn players cannot be right`);
}

// ---------- new players ----------
export function roleOf(raw) {
  const r = text(String(raw || '')).toLowerCase().split(/[,/;(]| and /)[0];
  return /wicket|keeper/.test(r) ? 'WK' : /all.?round/.test(r) ? 'AR' : /bowl/.test(r) ? 'BOWL' : /bat|order|open/.test(r) ? 'BAT' : '';
}
export function profileFrom(wiki) {
  const field = (n) => wiki.match(new RegExp(`\\|\\s*${n}\\s*=([^\\n]*)`, 'i'))?.[1].trim() || '';
  const country = field('country').match(/\{\{\s*cr[a-z-]*\s*\|\s*([A-Z]+)/i)?.[1].toUpperCase();
  const bowling = text(field('bowling')).toLowerCase();
  const bowlingStyle = bowling && bowling[0].toUpperCase() + bowling.slice(1);
  return { nationality: COUNTRY[country] || text(field('country')), role: roleOf(field('role')), battingStyle: /left/i.test(field('batting')) ? 'Left-hand bat' : 'Right-hand bat', bowlingStyle };
}
/** Simulator value, not official: grows with the price. */
export const ratingFor = (price) => Math.max(60, Math.min(88, Math.round(60 + 5 * Math.log2((price || 30) / 30))));

// ---------- photos ----------
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
export async function findPhotos(players, { wp, commons }) {
  const files = new Map();
  for (const batch of chunks(players.filter((p) => p.article), 50)) {
    const { query } = await wp({ action: 'query', prop: 'pageprops|pageimages', piprop: 'name', pilicense: 'free', pilimit: '50', redirects: '1', titles: batch.map((p) => p.article).join('|') });
    const section = new Set((query.redirects || []).filter((r) => r.tofragment).map((r) => r.to)); // redirects into a list or team page
    const next = new Map([...(query.normalized || []), ...(query.redirects || [])].map((r) => [r.from, r.to]));
    const pages = new Map(query.pages.map((p) => [p.title, p]));
    for (const p of batch) {
      let title = p.article;
      for (let i = 0; i < 3 && next.has(title); i++) title = next.get(title);
      const page = pages.get(title);
      // Somebody else can have the same name: the article must be about a cricketer
      if (page?.pageimage && !section.has(title) && !/^List of/.test(title) && /cricketer/i.test(page.pageprops?.['wikibase-shortdesc'] || '')) files.set(p.name, page.pageimage.replace(/_/g, ' '));
    }
  }
  const photos = {};
  for (const batch of chunks([...new Set(files.values())], 50)) {
    const { query } = await commons({ action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '500', iiextmetadatafilter: 'LicenseShortName|Artist', titles: batch.map((f) => `File:${f}`).join('|') });
    for (const page of query.pages) {
      const info = page.imageinfo?.[0];
      const licence = info?.extmetadata?.LicenseShortName?.value || '';
      if (!FREE.test(licence) || !/\.(jpe?g|png|webp)$/i.test(page.title)) continue;
      const author = text(info.extmetadata.Artist?.value || '') || 'Unknown author';
      for (const [name, file] of files) if (`File:${file}` === page.title) photos[name] = { photoUrl: info.thumburl.split('?')[0], photoCredit: `${author} · ${licence} · Wikimedia Commons`.slice(0, 120), photoSourceUrl: info.descriptionurl };
    }
  }
  return photos;
}

// ---------- the update ----------
const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(new URL(f, DATA), 'utf8')); } catch (e) { if (fallback) return fallback; throw e; } };
const write = (f, v) => fs.writeFileSync(new URL(f, DATA), `${JSON.stringify(v, null, 2)}\n`);
// Same player, spelled differently on Wikipedia
const SPELLING = { 'varun chakaravarthy': 'varun chakravarthy', 'vaibhav suryavanshi': 'vaibhav sooryavanshi', 't natarajan': 't. natarajan', 'abhishek porel': 'abishek porel', 'aryaman singh dhaliwal': 'aryaman singh' };

export function buildLive({ changes, bundled, profiles = {}, revision, now }) {
  const byKey = new Map(bundled.map((p) => [key(p.name), p]));
  const ours = (name) => byKey.get(key(SPELLING[key(name)] || name)) || null;
  const nameOf = (name) => ours(name)?.name || name;
  const unknown = [...changes.retained, ...changes.sold].map((p) => p.name).filter((n) => !ours(n));
  const added = changes.withdrawn.filter((w) => w.replacement).map(({ team, name, replacement: r }) => ({ name: nameOf(r.name), team, price: r.price, replaces: nameOf(name), date: r.date, ...profiles[r.name] }));
  return {
    live: { checkedAt: now, source: `https://en.wikipedia.org/w/index.php?oldid=${revision}`, out: changes.withdrawn.map((w) => ({ name: nameOf(w.name), team: w.team, reason: w.reason, date: w.date })), added },
    unknown,
    articles: new Map([...changes.retained, ...changes.sold].map((p) => [nameOf(p.name), p.article])),
  };
}

async function main() {
  const api = (host) => async (params) => {
    for (let i = 0; ; i++) {
      await new Promise((r) => setTimeout(r, 1000)); // one polite request a second
      const res = await fetch(`https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`, { headers: { 'User-Agent': UA } });
      if (res.ok) return res.json();
      if (i >= 4) throw new Error(`${res.status} from ${host}`);
      await new Promise((r) => setTimeout(r, 5000 * 2 ** i));
    }
  };
  const wp = api('en.wikipedia.org');
  const { parse } = await wp({ action: 'parse', page: PAGE, prop: 'wikitext|revid', redirects: '1' });
  const changes = readChanges(parse.wikitext);
  check(changes);

  const [head, ...lines] = fs.readFileSync(new URL('players-ipl2027.csv', DATA), 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
  const bundled = lines.map((c) => Object.fromEntries(head.map((h, i) => [h, c[i]]))).map((p) => ({ name: p.name }));
  const known = new Set(bundled.map((p) => key(p.name)));
  const profiles = {};
  for (const { replacement: r } of changes.withdrawn) {
    if (!r?.article || known.has(key(r.name))) continue;
    const page = await wp({ action: 'parse', page: r.article, prop: 'wikitext', redirects: '1' });
    if (page.parse) profiles[r.name] = { ...profileFrom(page.parse.wikitext), rating: ratingFor(r.price) };
  }
  const { live, unknown, articles } = buildLive({ changes, bundled, profiles, revision: parse.revid, now: new Date().toISOString() });
  write('live-2027.json', live);
  console.log(`${live.out.length} out, ${live.added.length} replacements${unknown.length ? `, not in our list: ${unknown.join(', ')}` : ''}`);

  if (process.argv.includes('--no-photos')) return;
  const photos = read('player-photos.json', {});
  for (const { replacement: r } of changes.withdrawn) if (r) articles.set(r.name, r.article);
  const missing = [...articles].filter(([name]) => !photos[name]).map(([name, article]) => ({ name, article }));
  const found = await findPhotos(missing, { wp, commons: api('commons.wikimedia.org') });
  write('player-photos.json', { ...photos, ...found });
  console.log(`${Object.keys(found).length} new photos, ${missing.length - Object.keys(found).length} players have no freely licensed photo yet`);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
