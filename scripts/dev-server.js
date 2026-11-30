#!/usr/bin/env node
// Zero-dependency local dev server.
//
//   node scripts/dev-server.js        (or: npm run dev)
//
// Serves the static files from the repo root AND routes /api/* to the same
// serverless functions Vercel runs in production, so the whole app - calendar,
// live scores, standings - works locally without the Vercel CLI or login.
//
// /api/* responses go through the real api/*.js handlers, including their
// module-memory caches, so behavior matches production closely.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 3000;

const API_ROUTES = {
    '/api/schedule': require('../api/schedule'),
    '/api/game':     require('../api/game'),
    '/api/standings':require('../api/standings'),
    '/api/playoffs': require('../api/playoffs'),
};

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
};

// Minimal Vercel-style res shim: setHeader/status/json/end.
function makeRes(out) {
    return {
        _status: 200,
        _headers: {},
        setHeader(k, v) { this._headers[k] = v; },
        status(c) { this._status = c; return this; },
        json(o) {
            this._headers['Content-Type'] = 'application/json';
            return this.end(JSON.stringify(o));
        },
        end(body) {
            const headers = { ...this._headers };
            if (!headers['Content-Type']) headers['Content-Type'] = 'text/plain; charset=utf-8';
            out.writeHead(this._status, headers);
            out.end(body === undefined ? '' : body);
            return this;
        },
    };
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // --- API routes ---
    const handler = API_ROUTES[url.pathname];
    if (handler) {
        const query = {};
        url.searchParams.forEach((v, k) => { query[k] = v; });
        Promise.resolve(handler({ method: req.method, query, headers: req.headers }, makeRes(res)))
            .catch(err => {
                console.error(`[api] ${url.pathname} error:`, err);
                if (!res.headersSent) {
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Internal dev-server error' }));
                }
            });
        return;
    }
    if (url.pathname.startsWith('/api/')) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unknown API route' }));
        return;
    }

    // --- Static files ---
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    // Prevent path traversal outside the repo root.
    const filePath = path.normalize(path.join(ROOT, rel));
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403); res.end('Forbidden'); return;
    }
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Not found: ' + rel);
            return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
        });
        res.end(data);
    });
});

server.listen(PORT, () => {
    console.log(`NHL Calendar dev server -> http://localhost:${PORT}`);
    console.log('(static files + /api/* via the real serverless functions)');
});
