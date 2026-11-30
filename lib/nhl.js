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

module.exports = { fetchNHL, NHL_API_HOST, NHL_TIMEOUT_MS };
