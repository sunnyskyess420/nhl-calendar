// Vercel serverless function: /api/playoffs?year=YYYY
// Builds the playoff bracket for the calendar year the playoffs are played
// (e.g. year=2027 covers the 2026-27 postseason, Apr-Jun 2027).
//
// Data source: /v1/schedule/<date> for every week Apr 1 - Jun 30. Playoff
// games carry gameType 3 and a rich seriesStatus object (round, series
// letter, seed teams, series wins, game number) which is everything the
// bracket view needs - no extra endpoints required.

const { fetchNHL, toScheduleGame } = require('../lib/nhl');

const CACHE_TTL_MS = 30 * 60 * 1000;   // 30 min - series scores move slowly
const _cache = new Map();              // year -> { at, payload }

function teamDisplayName(t) {
  return (t.commonName && t.commonName.default) ||
         (t.name && t.name.default) ||
         (t.placeName && t.placeName.default) || 'TBD';
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const year = parseInt((req.query && req.query.year) || '', 10);
  if (Number.isNaN(year) || year < 2020 || year > 2100) {
    return res.status(400).json({
      error: 'Missing or invalid year. Use: /api/playoffs?year=2027'
    });
  }

  const force = req.query && (req.query.fresh === '1' || req.query.fresh === 'true');
  const cached = _cache.get(year);
  if (!force && cached && (Date.now() - cached.at) < CACHE_TTL_MS) {
    return res.status(200).json(cached.payload);
  }

  try {
    // Weekly schedule probes covering Apr 1 through Jun 30.
    const weeksToFetch = [];
    const cur = new Date(Date.UTC(year, 3, 1));   // Apr 1
    const end = new Date(Date.UTC(year, 6, 1));   // Jul 1 (exclusive)
    while (cur < end) {
      weeksToFetch.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 7);
    }

    const responses = await Promise.all(
      weeksToFetch.map((d) => fetchNHL(`/v1/schedule/${d}`))
    );

    const seriesMap = new Map();   // key -> series under construction
    const nameByAbbrev = {};       // abbrev -> full team name (for seed labels)

    for (const data of responses) {
      if (!data || !Array.isArray(data.gameWeek)) continue;
      for (const day of data.gameWeek) {
        if (!Array.isArray(day.games)) continue;
        for (const g of day.games) {
          if (g.gameType !== 3) continue;   // playoffs only
          const ss = g.seriesStatus || {};
          const away = g.awayTeam || {};
          const home = g.homeTeam || {};
          if (away.abbrev) nameByAbbrev[away.abbrev] = teamDisplayName(away);
          if (home.abbrev) nameByAbbrev[home.abbrev] = teamDisplayName(home);

          const key = (ss.round != null && ss.seriesLetter != null)
            ? `${ss.round}-${ss.seriesLetter}`
            : [away.abbrev || '?', home.abbrev || '?'].sort().join('v');

          let s = seriesMap.get(key);
          if (!s) {
            s = {
              round: ss.round ?? null,
              title: ss.seriesTitle || null,
              letter: ss.seriesLetter || null,
              neededToWin: ss.neededToWin || 4,
              topSeed: { abbrev: ss.topSeedTeamAbbrev || null, wins: ss.topSeedWins || 0 },
              bottomSeed: { abbrev: ss.bottomSeedTeamAbbrev || null, wins: ss.bottomSeedWins || 0 },
              gameIds: new Set(),
              games: [],
              _latestGameNum: -1,
            };
            seriesMap.set(key, s);
          }
          // Adjacent weekly probes can return the same game twice.
          if (s.gameIds.has(g.id)) continue;
          s.gameIds.add(g.id);
          const game = toScheduleGame(g);
          game.seriesGameNumber = ss.gameNumberOfSeries ?? null;
          s.games.push(game);
          // seriesStatus wins are cumulative per game - keep the snapshot
          // from the most recent game in the series so the card shows the
          // current series score, not the score when it first appeared.
          if ((ss.gameNumberOfSeries ?? 0) >= s._latestGameNum) {
            s._latestGameNum = ss.gameNumberOfSeries ?? 0;
            s.topSeed.wins = ss.topSeedWins ?? s.topSeed.wins;
            s.bottomSeed.wins = ss.bottomSeedWins ?? s.bottomSeed.wins;
            s.neededToWin = ss.neededToWin ?? s.neededToWin;
          }
        }
      }
    }

    const series = Array.from(seriesMap.values()).map((s) => ({
      round: s.round,
      title: s.title,
      letter: s.letter,
      neededToWin: s.neededToWin,
      topSeed: { ...s.topSeed, name: nameByAbbrev[s.topSeed.abbrev] || s.topSeed.abbrev || 'TBD' },
      bottomSeed: { ...s.bottomSeed, name: nameByAbbrev[s.bottomSeed.abbrev] || s.bottomSeed.abbrev || 'TBD' },
      decided: s.topSeed.wins >= s.neededToWin || s.bottomSeed.wins >= s.neededToWin,
      gamesPlayed: s.games.length,
      games: s.games.sort((a, b) => (a.seriesGameNumber || 99) - (b.seriesGameNumber || 99)),
    })).sort((a, b) =>
      (a.round ?? 99) - (b.round ?? 99) ||
      String(a.letter ?? '').localeCompare(String(b.letter ?? ''))
    );

    const payload = { year, series };
    _cache.set(year, { at: Date.now(), payload });
    return res.status(200).json(payload);
  } catch (err) {
    const msg = (err && err.message) || String(err);
    return res.status(502).json({
      error: `Could not reach the NHL API for the ${year} playoffs. (${msg})`
    });
  }
};
