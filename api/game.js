// Vercel serverless function: /api/game?id=<gamePk>
// Returns live game detail from the NHL API: scores, period info, goal list
// with scorers, assists, time, strength, highlight URLs, penalties, and a
// slimmed-down box score (skaters + goalies).

const { fetchNHL } = require('../lib/nhl');

// playerByGameStats name fields arrive as {default: "T. Konecny"} (or a
// plain string); normalize both. Same for other localized fields.
function localized(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v.default != null ? String(v.default) : null;
  return String(v);
}

function playerDisplayName(p) {
  if (!p) return 'Unknown';
  const n = localized(p.name);
  if (n) return n;
  const first = (p.firstName && p.firstName.default) || '';
  const last = (p.lastName && p.lastName.default) || '';
  return (first + ' ' + last).trim() || 'Unknown';
}

// Slim one team's boxscore: skaters sorted by points, then goalies.
function slimTeamStats(teamStats) {
  if (!teamStats) return { skaters: [], goalies: [] };
  const skaters = [];
  for (const group of ['forwards', 'defense']) {
    for (const p of (teamStats[group] || [])) {
      skaters.push({
        num: p.sweaterNumber ?? null,
        name: playerDisplayName(p),
        pos: p.position || null,
        g: p.goals ?? 0, a: p.assists ?? 0, pts: p.points ?? 0,
        pm: p.plusMinus ?? null, pim: p.pim ?? 0, sog: p.sog ?? 0,
        hits: p.hits ?? 0, blk: p.blockedShots ?? 0,
        pp: p.powerPlayGoals ?? 0, toi: p.toi || null,
      });
    }
  }
  skaters.sort((a, b) => (b.pts - a.pts) || (b.g - a.g));
  const goalies = (teamStats.goalies || []).map(p => ({
    num: p.sweaterNumber ?? null,
    name: playerDisplayName(p),
    // savePctg arrives as a fraction (0.9318) - render as a percentage.
    sv: p.savePctg != null ? (p.savePctg * 100).toFixed(1) + '%' : null,
    sa: p.shotsAgainst ?? null,
    ga: p.goalsAgainst ?? null,
    toi: p.toi || null,
  }));
  return { skaters, goalies };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const gameId = req.query && req.query.id;
  if (!gameId || !/^\d{6,12}$/.test(gameId)) {
    return res.status(400).json({
      error: 'Missing or invalid game id. Use: /api/game?id=2026020056'
    });
  }

  try {
    // Landing has scoring/penalties/three-stars; boxscore has player stats.
    // Boxscore failure must not sink the whole detail response.
    const [data, boxscore] = await Promise.all([
      fetchNHL(`/v1/gamecenter/${gameId}/landing`),
      fetchNHL(`/v1/gamecenter/${gameId}/boxscore`).catch(() => null),
    ]);

    // Slim down the response - we only need a subset of fields.
    const away = data.awayTeam || {};
    const home = data.homeTeam || {};
    const summary = data.summary || {};
    const scoring = Array.isArray(summary.scoring) ? summary.scoring : [];

    // Flatten scoring into a single goals array
    const goals = [];
    for (const periodScoring of scoring) {
      const pd = periodScoring.periodDescriptor || {};
      if (!Array.isArray(periodScoring.goals)) continue;
      for (const g of periodScoring.goals) {
        goals.push({
          period: pd.number || null,
          periodType: pd.periodType || null,
          timeInPeriod: g.timeInPeriod || null,
          strength: g.strength || null,           // 'ev' | 'pp' | 'sh' | 'en'
          team: (g.teamAbbrev && g.teamAbbrev.default) || null,
          scorer: (g.name && g.name.default) || ((g.firstName && g.firstName.default) + ' ' + (g.lastName && g.lastName.default)),
          scorerId: g.playerId || null,
          goalsToDate: g.goalsToDate || 0,
          assists: (g.assists || []).map(a => ({
            name: (a.name && a.name.default) || ((a.firstName && a.firstName.default) + ' ' + (a.lastName && a.lastName.default)),
            assistsToDate: a.assistsToDate || 0,
            sweaterNumber: a.sweaterNumber || null,
          })),
          awayScore: g.awayScore,
          homeScore: g.homeScore,
          leadingTeam: (g.leadingTeamAbbrev && g.leadingTeamAbbrev.default) || null,
          highlightUrl: g.highlightClipSharingUrl || null,
        });
      }
    }

    // Flatten penalties into a single list (per period -> per penalty).
    const penalties = [];
    const penaltyPeriods = Array.isArray(summary.penalties) ? summary.penalties : [];
    for (const periodPenalties of penaltyPeriods) {
      const pd = periodPenalties.periodDescriptor || {};
      if (!Array.isArray(periodPenalties.penalties)) continue;
      for (const p of periodPenalties.penalties) {
        penalties.push({
          period: pd.number || null,
          periodType: pd.periodType || null,
          timeInPeriod: p.timeInPeriod || null,
          team: (p.teamAbbrev && p.teamAbbrev.default) || null,
          player: playerDisplayName(p.committedByPlayer),
          num: (p.committedByPlayer && p.committedByPlayer.sweaterNumber) || null,
          duration: p.duration || null,
          type: p.type || null,                     // 'MIN' | 'MATCH'
          desc: p.descKey || null,                  // e.g. 'holding', 'tripping'
        });
      }
    }

    // Player stats from the boxscore endpoint (may be null if it failed).
    const pbg = (boxscore && boxscore.playerByGameStats) || null;
    const playerStats = pbg ? {
      away: slimTeamStats(pbg.awayTeam),
      home: slimTeamStats(pbg.homeTeam),
    } : null;

    return res.status(200).json({
      gamePk: data.id,
      gameState: data.gameState || null,                    // 'LIVE' | 'OFF' | 'FUT' | 'PRE' | 'CRIT'
      gameScheduleState: data.gameScheduleState || null,
      startTimeUTC: data.startTimeUTC || null,
      venue: (data.venue && data.venue.default) || null,
      periodDescriptor: data.periodDescriptor || null,     // current period
      clock: data.clock || null,
      awayTeam: {
        abbrev: away.abbrev,
        name: (away.commonName && away.commonName.default) || (away.placeName && away.placeName.default) || null,
        score: away.score !== undefined ? away.score : null,
        sog: away.sog !== undefined ? away.sog : null,
      },
      homeTeam: {
        abbrev: home.abbrev,
        name: (home.commonName && home.commonName.default) || (home.placeName && home.placeName.default) || null,
        score: home.score !== undefined ? home.score : null,
        sog: home.sog !== undefined ? home.sog : null,
      },
      goals: goals,
      penalties: penalties,
      playerStats: playerStats,
    });
  } catch (err) {
    const msg = (err && err.message) || String(err);
    return res.status(502).json({
      error: `Could not reach the NHL API for game ${gameId}. (${msg})`
    });
  }
};
