// Rebuilds scripts/data/players-ipl2025.csv from the existing dataset + scripts/data/ipl2025-sources.json
// (see fetch-player-sources.mjs). Offline and deterministic.
//
//   node scripts/build-player-dataset.mjs
//
// Rules:
// - Existing players keep every field (name spelling, role, rating, base price...). Only licensed photo
//   fields and the data source are added. Names are never changed: seeding upserts by (name, season).
// - Players listed in a 2025 squad table but missing from the dataset are added, but only when the source
//   gives a clear role; withdrawn players and players without a sourced role are not added (reported).
// - New players' rating and base price are SIMULATOR values derived from their public 2025 salary
//   (formula below); they are not cricket statistics. No statistics are added.
// - Roles in the source that disagree with the existing dataset are reported, not applied.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const CSV = path.join(DATA, 'players-ipl2025.csv');
const REPORT = path.join(DATA, 'PLAYER_DATA_REPORT.md');
const src = JSON.parse(fs.readFileSync(path.join(DATA, 'ipl2025-sources.json'), 'utf8'));

// Same player, different public spelling (the dataset keeps its spelling).
const ALIASES = {
  'varun chakaravarthy': 'varun chakravarthy',
  'vaibhav suryavanshi': 'vaibhav sooryavanshi',
  'abishek porel': 'abhishek porel',
};
const COUNTRY_FIX = { WIN: 'West Indies' };
const norm = (s) => s.normalize('NFKD').replace(/[^\w ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Map a Wikipedia infobox role to BAT/BOWL/AR/WK using its first stated role; '' if unclear. */
export function mapRole(raw) {
  const r = String(raw || '')
    .replace(/<ref.*$/i, '')
    .replace(/\[\[|\]\]/g, '') // wiki links, e.g. "[[Bowler (cricket)" (the source cell is cut at the link's "|")
    .replace(/\(cricket\)/gi, '')
    .replace(/#/g, ' ')
    .toLowerCase()
    .split(/[,/;(]| and /)[0]
    .trim();
  if (!r || /occasional/.test(r)) return '';
  if (/wicket|keeper/.test(r)) return 'WK';
  if (/all.?round/.test(r)) return 'AR';
  if (/bowl/.test(r)) return 'BOWL';
  if (/bat|top order|middle order|opening/.test(r)) return 'BAT';
  return '';
}

const SLABS = [30, 50, 75, 100, 125, 150, 200];
/** Simulator base price: highest IPL base-price slab not above the player's 2025 salary (lakhs). */
const basePriceFor = (salary) => SLABS.filter((s) => s <= (salary || 30)).pop();
/** Simulator rating (60-88): grows with log2 of salary, +3 for internationally capped players. */
const ratingFor = (salary, capped) => Math.max(60, Math.min(88, Math.round(60 + 5 * Math.log2((salary || 30) / 30)) + (capped ? 3 : 0)));
const batting = (s) => ({ 'Right-handed': 'Right-hand bat', 'Left-handed': 'Left-hand bat' })[s] || s;
const credit = (img) => `${img.artist || 'Unknown author'} · ${img.license} · Wikimedia Commons`.slice(0, 120);
const thumb = (img) => img.thumbUrl.split('?')[0];

const existing = parse(fs.readFileSync(CSV, 'utf8'), { columns: true, skip_empty_lines: true, trim: true, bom: true });
const bySrc = new Map();
for (const p of src.players) bySrc.set(`${norm(p.name)}|${p.team}`, p);
const findSrc = (name, team) => {
  const k = ALIASES[norm(name)] || norm(name);
  return bySrc.get(`${k}|${team}`) || src.players.find((p) => norm(p.name) === k) || null;
};
const pageFor = (team) => src.pages[team]?.url || '';

const out = [];
const roleReview = [];
const unmatched = [];
for (const row of existing) {
  const s = findSrc(row.name, row.previousTeam);
  if (!s) unmatched.push(row.name);
  const sourcedRole = s ? mapRole(s.infoboxRole) : '';
  if (sourcedRole && sourcedRole !== row.role) roleReview.push({ name: row.name, team: row.previousTeam, dataset: row.role, infobox: s.infoboxRole.replace(/<ref.*$/i, '').replace(/\[\[/g, ''), mapped: sourcedRole });
  out.push({
    ...row,
    photoUrl: s?.image ? thumb(s.image) : '',
    photoCredit: s?.image ? credit(s.image) : '',
    photoSourceUrl: s?.image ? s.image.pageUrl : '',
    dataSource: s ? `IPL 2025 squad: ${pageFor(s.team)}` : row.dataSource || '',
  });
}

const have = new Set(existing.map((r) => ALIASES[norm(r.name)] || norm(r.name)));
const added = [];
const skipped = [];
for (const s of src.players) {
  if (have.has(norm(s.name))) continue;
  const role = mapRole(s.infoboxRole);
  if (s.withdrawn) { skipped.push({ ...s, why: 'withdrawn from the 2025 squad' }); continue; }
  if (!role) { skipped.push({ ...s, why: s.infoboxRole ? `role unclear in source ("${s.infoboxRole}")` : 'no role in source' }); continue; }
  have.add(norm(s.name));
  const row = {
    name: s.name,
    nationality: COUNTRY_FIX[s.nationality] || s.nationality,
    role,
    battingStyle: batting(s.battingStyle),
    bowlingStyle: s.bowlingStyle,
    basePrice: String(basePriceFor(s.salaryLakhs)),
    rating: String(ratingFor(s.salaryLakhs, s.capped)),
    previousTeam: s.team,
    season: '2025',
    available: 'true',
    photoUrl: s.image ? thumb(s.image) : '',
    photoCredit: s.image ? credit(s.image) : '',
    photoSourceUrl: s.image ? s.image.pageUrl : '',
    dataSource: `IPL 2025 squad: ${pageFor(s.team)}`,
  };
  added.push(row);
  out.push(row);
}

const cols = ['name', 'nationality', 'role', 'battingStyle', 'bowlingStyle', 'basePrice', 'rating', 'previousTeam', 'season', 'available', 'photoUrl', 'photoCredit', 'photoSourceUrl', 'dataSource'];
const q = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
fs.writeFileSync(CSV, `${[cols.join(','), ...out.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n')}\n`);

const count = (rows, k) => rows.reduce((a, r) => ((a[r[k]] = (a[r[k]] || 0) + 1), a), {});
const roles = count(out, 'role');
const photos = out.filter((r) => r.photoUrl).length;
const licences = out.filter((r) => r.photoUrl).reduce((a, r) => { const l = r.photoCredit.split(' · ').at(-2); a[l] = (a[l] || 0) + 1; return a; }, {});
const md = `# Player dataset report (IPL 2025)

Generated by \`node scripts/build-player-dataset.mjs\` from \`ipl2025-sources.json\` (fetched ${src.generatedAt.slice(0, 10)}).

## Sources
- **Squads, nationality, batting/bowling style, 2025 team:** English Wikipedia 2025 team season articles
  (squad tables citing the ESPNcricinfo IPL 2025 squad lists), CC BY-SA 4.0. Revisions used:
${Object.entries(src.pages).map(([t, p]) => `  - ${t}: [${p.title}](${p.url})`).join('\n')}
- **Roles of added players:** the "role" field of each player's Wikipedia infobox.
- **Photos:** Wikimedia Commons (via Wikidata P18), free licences only; author and licence are stored with
  every photo and shown in the app.
- **Ratings and base prices are simulator values, not statistics.** Existing players keep their values.
  Added players: base price = highest IPL base-price slab not above their 2025 salary; rating =
  60 + 5·log2(salary / ₹30 L), +3 if internationally capped, clamped to 60–88. No cricket statistics are included.

## Totals
| | Count |
|---|---|
| Players before | ${existing.length} |
| Players added | ${added.length} |
| Players after | ${out.length} |
| Batters (BAT) | ${roles.BAT || 0} |
| Bowlers (BOWL) | ${roles.BOWL || 0} |
| All-rounders (AR) | ${roles.AR || 0} |
| Wicketkeepers (WK) | ${roles.WK || 0} |
| With licensed photo | ${photos} |
| Initials avatar (no free photo) | ${out.length - photos} |

Photo licences: ${Object.entries(licences).map(([l, n]) => `${l} ${n}`).join(', ')}.

Players per team: ${Object.entries(count(out, 'previousTeam')).map(([t, n]) => `${t} ${n}`).join(', ')}.

## Not added (${skipped.length})
${skipped.map((s) => `- ${s.name} (${s.team}): ${s.why}`).join('\n')}

## Roles to review (${roleReview.length})
The dataset role was kept. The Wikipedia infobox describes a player's whole career, so it can differ from the
IPL squad listing; review these before changing them.

| Player | Team | Dataset | Infobox | Infobox maps to |
|---|---|---|---|---|
${roleReview.map((r) => `| ${r.name} | ${r.team} | ${r.dataset} | ${r.infobox} | ${r.mapped} |`).join('\n')}

Existing players without a squad match: ${unmatched.length ? unmatched.join(', ') : 'none'}.
Duplicate names after the build: ${out.length - new Set(out.map((r) => norm(r.name))).size}.
`;
fs.writeFileSync(REPORT, md);
console.log(`before ${existing.length}, added ${added.length}, after ${out.length}; roles ${JSON.stringify(roles)}; photos ${photos}; skipped ${skipped.length}; role review ${roleReview.length}; unmatched ${unmatched.length}`);
