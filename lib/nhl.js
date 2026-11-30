// Shared NHL API client for the Vercel serverless functions.
// Uses fetch with an AbortController timeout - simple and reliable on the
// Vercel Hobby tier. All three endpoints hit the same public host.

const NHL_API_HOST = 'api-web.nhle.com';
const NHL_TIMEOUT_MS = 12000;

// GET https://api-web.nhle.com<path> -> parsed JSON.
// Throws on non-2xx or timeout; callers turn that into a 502.
async function fetchNHL(path) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NHL_TIMEOUT_MS);
    try {
        const response = await fetch(`https://${NHL_API_HOST}${path}`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'nhl-calendar/1.0',
            },
            signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!response.ok) {
            throw new Error(`NHL API returned ${response.status}`);
        }
        return await response.json();
    } catch (err) {
        clearTimeout(timeout);
        throw err;
    }
}

// Transform a raw /v1/schedule game into the calendar's display shape.
// Shared by api/schedule.js and api/playoffs.js so game rows render
// identically in every view.
function toScheduleGame(g) {
    const away = g.awayTeam || {};
    const home = g.homeTeam || {};
    const teamName = (t) =>
        (t.commonName && t.commonName.default) ||
        (t.name && t.name.default) ||
        (t.placeName && t.placeName.default) || 'Unknown';
    const venueName = (g.venue && (g.venue.default || g.venue)) || 'TBD';
    return {
        gameDate: g.startTimeUTC,
        gamePk: g.id,
        venue: { name: venueName },
        status: {
            abstractGameState: g.gameState || 'Preview',
            detailedState: g.gameScheduleState || (g.gameState || 'Scheduled'),
        },
        gameState: g.gameState || null,
        period: g.periodDescriptor || null,
        clock: g.clock || null,
        teams: {
            away: {
                team: { name: teamName(away), abbreviation: away.abbrev || '???' },
                score: (away.score !== undefined ? away.score : null),
                sog:   (away.sog   !== undefined ? away.sog   : null),
                logo:  away.logo   || null,
            },
            home: {
                team: { name: teamName(home), abbreviation: home.abbrev || '???' },
                score: (home.score !== undefined ? home.score : null),
                sog:   (home.sog   !== undefined ? home.sog   : null),
                logo:  home.logo   || null,
            },
        },
    };
}

module.exports = { fetchNHL, toScheduleGame, NHL_API_HOST, NHL_TIMEOUT_MS };
