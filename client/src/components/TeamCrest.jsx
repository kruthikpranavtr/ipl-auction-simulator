import { crestSvg } from '../lib/crests.js';

/** Crest of a simulator team. team: { name, shortName, color } */
export default function TeamCrest({ team, size = 40, className = '' }) {
  // The drawing comes from our own fixed list; the only outside value is a checked colour
  const color = /^#[0-9a-f]{6}$/i.test(team.color) ? team.color : undefined;
  return <span role="img" aria-label={`${team.name || team.shortName} crest`} className={`inline-block shrink-0 ${className}`} style={{ width: size, height: size * 1.12 }} dangerouslySetInnerHTML={{ __html: crestSvg({ shortName: team.shortName, color }) }} />;
}
