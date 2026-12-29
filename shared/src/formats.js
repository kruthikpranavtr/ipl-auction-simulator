/**
 * Ready-made auctions for the start screen. Money is in lakhs.
 * The mini auction uses the real ₹130 Cr purse and 25-player limit of 2027. The others are simulator values.
 */
const TIMING = { bidTimerSec: 10, bidResetSec: 6, intermissionSec: 2 };

export const FORMATS = {
  mini: {
    label: 'Mini Auction 2027',
    rules: { teamCount: 10, budget: 13000, minSquad: 23, maxSquad: 25, maxOverseas: 8, roleMin: { BAT: 4, BOWL: 6, AR: 4, WK: 2 }, poolSize: 0, playerOrder: 'sets', ...TIMING },
  },
  mega: {
    label: 'Mega Auction',
    rules: { teamCount: 10, budget: 12000, minSquad: 18, maxSquad: 25, maxOverseas: 8, roleMin: { BAT: 4, BOWL: 6, AR: 4, WK: 2 }, poolSize: 0, playerOrder: 'sets', ...TIMING },
  },
  quick: {
    label: 'Quick Auction',
    rules: { teamCount: 4, budget: 10000, minSquad: 11, maxSquad: 18, maxOverseas: 6, poolSize: 60, playerOrder: 'sets', ...TIMING },
  },
};
