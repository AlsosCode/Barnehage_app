const fs = require('fs');
const path = require('path');

const DATA_PATH = path.join(__dirname, '..', 'data', 'football.json');

function loadData() {
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
}

// Poisson probability: P(X = k) for mean lambda
function poisson(lambda, k) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i++) logP -= Math.log(i);
  return Math.exp(logP);
}

// Map ELO to a multiplier (1200=0.3, 1500=1.0, 1850+=2.0)
// Used for both attack output and defense weakness (inverted for defense)
function eloToMult(elo) {
  const factor = Math.min(1.0, Math.max(0, (elo - 1200) / 700));
  return 0.3 + factor * 1.7; // range 0.3–2.0
}

// Build per-team 2026 stats
function compute2026Stats(teams, matches) {
  const stats = {};
  teams.forEach(t => {
    stats[t.id] = { goalsFor: 0, goalsAgainst: 0, played: 0, wins: 0, draws: 0, losses: 0, points: 0 };
  });

  matches.forEach(m => {
    const h = stats[m.homeTeam];
    const a = stats[m.awayTeam];
    if (!h || !a) return;

    h.goalsFor += m.homeGoals;
    h.goalsAgainst += m.awayGoals;
    h.played++;
    a.goalsFor += m.awayGoals;
    a.goalsAgainst += m.homeGoals;
    a.played++;

    if (m.homeGoals > m.awayGoals) {
      h.wins++; h.points += 3; a.losses++;
    } else if (m.homeGoals === m.awayGoals) {
      h.draws++; h.points++; a.draws++; a.points++;
    } else {
      a.wins++; a.points += 3; h.losses++;
    }
  });

  return stats;
}

const LEAGUE_AVG = 1.25;   // WC average goals per team per match
const HOME_ADV   = 1.08;   // Small home advantage at WC (often neutral venues)

// Returns { attackMult, defWeaknessMult } for a team
// attackMult:      how many times more/less goals they score vs avg (>1 = good attack)
// defWeaknessMult: how many times easier/harder it is to score against them (>1 = weak defense)
function getMultipliers(team, stats2026) {
  const eloAttack     = eloToMult(team.eloRating);
  const eloDefWeakness = Math.max(0.3, 2.3 - eloAttack); // inverted: strong team = hard to score against

  const s = stats2026[team.id];
  if (!s || s.played === 0) {
    return { attackMult: eloAttack, defWeaknessMult: eloDefWeakness };
  }

  // Weight actual form more as games increase (max 60%)
  const fw = Math.min(0.6, s.played * 0.2);
  const ew = 1 - fw;

  // Actual stats as multipliers relative to league average
  // Floor at 0.25 to avoid division/extreme results from small samples
  const actualAttack     = Math.max(0.25, (s.goalsFor / s.played) / LEAGUE_AVG);
  const actualDefWeakness = Math.max(0.25, Math.min(2.5, (s.goalsAgainst / s.played) / LEAGUE_AVG));

  return {
    attackMult:     eloAttack     * ew + actualAttack     * fw,
    defWeaknessMult: eloDefWeakness * ew + actualDefWeakness * fw,
  };
}

// Small H2H adjustment (±8%) based on WC history and 2026 results
function getH2HFactor(homeId, awayId, matches2026, worldCups) {
  let homeWins = 0, awayWins = 0, total = 0;

  matches2026.forEach(m => {
    const hIsHome = m.homeTeam === homeId && m.awayTeam === awayId;
    const aIsHome = m.homeTeam === awayId && m.awayTeam === homeId;
    if (!hIsHome && !aIsHome) return;
    total++;
    if (hIsHome) {
      if (m.homeGoals > m.awayGoals) homeWins++;
      else if (m.awayGoals > m.homeGoals) awayWins++;
    } else {
      if (m.homeGoals > m.awayGoals) awayWins++;
      else if (m.awayGoals > m.homeGoals) homeWins++;
    }
  });

  worldCups.forEach(wc => {
    (wc.keyMatches || []).forEach(m => {
      const involves = (m.home === homeId && m.away === awayId) || (m.home === awayId && m.away === homeId);
      if (!involves) return;
      total++;
      const winner = m.pens || (m.homeGoals > m.awayGoals ? m.home : m.home === m.away ? null : m.away);
      if (winner === homeId) homeWins++;
      else if (winner === awayId) awayWins++;
    });
  });

  if (total === 0) return { homeAdj: 1.0, awayAdj: 1.0 };

  const homeRate = homeWins / total;
  const awayRate = awayWins / total;
  return {
    homeAdj: 1.0 + (homeRate - 0.38) * 0.2,
    awayAdj: 1.0 + (awayRate - 0.38) * 0.2,
  };
}

function scoreMatrix(lHome, lAway, maxGoals = 7) {
  const m = [];
  for (let h = 0; h <= maxGoals; h++) {
    m[h] = [];
    for (let a = 0; a <= maxGoals; a++) {
      m[h][a] = poisson(lHome, h) * poisson(lAway, a);
    }
  }
  return m;
}

function outcomeProbs(matrix) {
  let homeWin = 0, draw = 0, awayWin = 0;
  for (let h = 0; h < matrix.length; h++) {
    for (let a = 0; a < matrix[h].length; a++) {
      if (h > a) homeWin += matrix[h][a];
      else if (h === a) draw += matrix[h][a];
      else awayWin += matrix[h][a];
    }
  }
  return { homeWin, draw, awayWin };
}

function mostLikelyScore(matrix) {
  let best = { h: 0, a: 0, prob: 0 };
  for (let h = 0; h < matrix.length; h++) {
    for (let a = 0; a < matrix[h].length; a++) {
      if (matrix[h][a] > best.prob) best = { h, a, prob: matrix[h][a] };
    }
  }
  return { homeGoals: best.h, awayGoals: best.a, probability: +(best.prob * 100).toFixed(1) };
}

function topScorelines(matrix) {
  const lines = [];
  for (let h = 0; h < matrix.length; h++) {
    for (let a = 0; a < matrix[h].length; a++) {
      lines.push({ score: `${h}-${a}`, probability: +(matrix[h][a] * 100).toFixed(1) });
    }
  }
  return lines.sort((a, b) => b.probability - a.probability).slice(0, 6);
}

// ─── Main Prediction Function ────────────────────────────────────────────────

function predictMatch(homeTeamId, awayTeamId) {
  const data = loadData();
  const { teams, matches2026, worldCups } = data;

  const homeTeam = teams.find(t => t.id === homeTeamId);
  const awayTeam = teams.find(t => t.id === awayTeamId);
  if (!homeTeam) throw new Error(`Team not found: ${homeTeamId}`);
  if (!awayTeam) throw new Error(`Team not found: ${awayTeamId}`);

  const stats2026 = compute2026Stats(teams, matches2026);
  const hm = getMultipliers(homeTeam, stats2026);
  const am = getMultipliers(awayTeam, stats2026);
  const h2h = getH2HFactor(homeTeamId, awayTeamId, matches2026, worldCups);

  // lambda = attackMult_home × defWeaknessMult_away × leagueAvg
  const lambdaHome = hm.attackMult * am.defWeaknessMult * LEAGUE_AVG * HOME_ADV * h2h.homeAdj;
  const lambdaAway = am.attackMult * hm.defWeaknessMult * LEAGUE_AVG * h2h.awayAdj;

  const matrix = scoreMatrix(lambdaHome, lambdaAway);
  const probs   = outcomeProbs(matrix);
  const topLine = mostLikelyScore(matrix);
  const lines   = topScorelines(matrix);

  const hs = stats2026[homeTeamId] || {};
  const as = stats2026[awayTeamId] || {};

  return {
    homeTeam: {
      id: homeTeam.id, name: homeTeam.name, flag: homeTeam.flag,
      eloRating: homeTeam.eloRating, fifaRanking: homeTeam.fifaRanking,
      worldCupWins: homeTeam.worldCupWins, group: homeTeam.group2026,
      form2026: { played: hs.played||0, wins: hs.wins||0, draws: hs.draws||0, losses: hs.losses||0, goalsFor: hs.goalsFor||0, goalsAgainst: hs.goalsAgainst||0, points: hs.points||0 },
    },
    awayTeam: {
      id: awayTeam.id, name: awayTeam.name, flag: awayTeam.flag,
      eloRating: awayTeam.eloRating, fifaRanking: awayTeam.fifaRanking,
      worldCupWins: awayTeam.worldCupWins, group: awayTeam.group2026,
      form2026: { played: as.played||0, wins: as.wins||0, draws: as.draws||0, losses: as.losses||0, goalsFor: as.goalsFor||0, goalsAgainst: as.goalsAgainst||0, points: as.points||0 },
    },
    prediction: {
      expectedGoals: { home: +lambdaHome.toFixed(2), away: +lambdaAway.toFixed(2) },
      probabilities: {
        homeWin: +(probs.homeWin * 100).toFixed(1),
        draw:    +(probs.draw    * 100).toFixed(1),
        awayWin: +(probs.awayWin * 100).toFixed(1),
      },
      mostLikelyScore: topLine,
      topScorelines: lines,
      verdict:
        probs.homeWin > probs.awayWin && probs.homeWin > probs.draw ? `${homeTeam.name} win` :
        probs.awayWin > probs.homeWin && probs.awayWin > probs.draw ? `${awayTeam.name} win` :
        'Draw likely',
    },
  };
}

// ─── Group Standings ─────────────────────────────────────────────────────────

function getGroupStandings() {
  const data = loadData();
  const stats = compute2026Stats(data.teams, data.matches2026);
  const groups = {};

  data.teams.forEach(t => {
    if (!groups[t.group2026]) groups[t.group2026] = [];
    const s = stats[t.id] || {};
    groups[t.group2026].push({
      team: { id: t.id, name: t.name, flag: t.flag },
      played: s.played||0, wins: s.wins||0, draws: s.draws||0, losses: s.losses||0,
      goalsFor: s.goalsFor||0, goalsAgainst: s.goalsAgainst||0,
      goalDiff: (s.goalsFor||0) - (s.goalsAgainst||0),
      points: s.points||0,
    });
  });

  Object.keys(groups).forEach(g => {
    groups[g].sort((a, b) => b.points - a.points || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor);
  });

  return groups;
}

// ─── Recent 2026 Results ──────────────────────────────────────────────────────

function getRecentMatches(limit = 12) {
  const data = loadData();
  const teamMap = Object.fromEntries(data.teams.map(t => [t.id, t]));

  return data.matches2026
    .slice()
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, limit)
    .map(m => ({
      ...m,
      homeTeamName: teamMap[m.homeTeam]?.name,
      homeTeamFlag: teamMap[m.homeTeam]?.flag,
      awayTeamName: teamMap[m.awayTeam]?.name,
      awayTeamFlag: teamMap[m.awayTeam]?.flag,
    }));
}

// Teams that appeared in historical WCs but not 2026 — minimal lookup for display
const HIST_TEAMS = {
  ITA: { name: 'Italy',       flag: '🇮🇹' },
  DEN: { name: 'Denmark',     flag: '🇩🇰' },
  ROM: { name: 'Romania',     flag: '🇷🇴' },
  BUL: { name: 'Bulgaria',    flag: '🇧🇬' },
  RUS: { name: 'Russia',      flag: '🇷🇺' },
  CRC: { name: 'Costa Rica',  flag: '🇨🇷' },
  UKR: { name: 'Ukraine',     flag: '🇺🇦' },
};

// ─── World Cup History ────────────────────────────────────────────────────────

function getWorldCupHistory() {
  const data = loadData();
  const teamMap = Object.fromEntries(data.teams.map(t => [t.id, t]));

  function resolveTeam(id) {
    if (!id) return null;
    return teamMap[id] || HIST_TEAMS[id] || { name: id, flag: '🏳️' };
  }

  return data.worldCups.map(wc => ({
    year: wc.year,
    host: wc.host,
    winner:   { id: wc.winner,   ...resolveTeam(wc.winner)   },
    runnerUp: { id: wc.runnerUp, ...resolveTeam(wc.runnerUp) },
    third:    { id: wc.third,    ...resolveTeam(wc.third)    },
    topScorer: wc.topScorer,
    topScorerGoals: wc.topScorerGoals,
    totalGoals: wc.totalGoals,
    final: wc.keyMatches?.find(m => m.round === 'F'),
  }));
}

// ─── All Teams ────────────────────────────────────────────────────────────────

function getAllTeams() {
  const data = loadData();
  const stats = compute2026Stats(data.teams, data.matches2026);
  return data.teams.map(t => ({
    ...t,
    form2026: stats[t.id] || { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0 },
  }));
}

module.exports = { predictMatch, getGroupStandings, getRecentMatches, getWorldCupHistory, getAllTeams };
