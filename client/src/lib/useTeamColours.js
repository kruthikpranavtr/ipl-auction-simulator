import { useEffect, useState } from 'react';
import { chooseTeam, currentKit, currentTeam } from './kits.js';

/** Give the site this team's colours. */
export function useTeamColours(team) {
  useEffect(() => { if (team?.shortName && team.color) chooseTeam(team); }, [team?.shortName, team?.color]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** { kit, team }, updated when either changes. */
export function useColours() {
  const [now, setNow] = useState({ kit: currentKit(), team: currentTeam() });
  useEffect(() => {
    const on = () => setNow({ kit: currentKit(), team: currentTeam() });
    window.addEventListener('kit', on);
    return () => window.removeEventListener('kit', on);
  }, []);
  return now;
}
