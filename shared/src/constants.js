export const ROLES = ['BAT', 'BOWL', 'AR', 'WK'];

export const ROLE_LABELS = {
  BAT: 'Batter',
  BOWL: 'Bowler',
  AR: 'All-rounder',
  WK: 'Wicketkeeper',
};

export const AI_DIFFICULTIES = ['easy', 'medium', 'hard'];

export const AUCTION_STATUS = {
  LOBBY: 'lobby', // multiplayer room waiting for players
  READY: 'ready', // created, not started
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'completed',
};

export const GAME_MODES = ['solo', 'friends'];

export const HOME_COUNTRY = 'India';

/** Default 10 franchise slots. Fictional names to avoid using real franchise trademarks. */
export const DEFAULT_TEAMS = [
  { name: 'Mumbai Mariners', shortName: 'MUM', color: '#1d4ed8' },
  { name: 'Chennai Chargers', shortName: 'CHE', color: '#eab308' },
  { name: 'Bengaluru Blazers', shortName: 'BLR', color: '#dc2626' },
  { name: 'Kolkata Knights', shortName: 'KOL', color: '#7c3aed' },
  { name: 'Delhi Dynamos', shortName: 'DEL', color: '#2563eb' },
  { name: 'Punjab Panthers', shortName: 'PUN', color: '#e11d48' },
  { name: 'Rajasthan Rangers', shortName: 'RAJ', color: '#db2777' },
  { name: 'Hyderabad Hawks', shortName: 'HYD', color: '#f97316' },
  { name: 'Gujarat Gladiators', shortName: 'GUJ', color: '#0f766e' },
  { name: 'Lucknow Lions', shortName: 'LKO', color: '#0891b2' },
];
