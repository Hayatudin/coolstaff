"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const zlib_1 = __importDefault(require("zlib"));
// Preserve Passenger's injected port before loading dotenv
const PASSENGER_PORT = process.env.PORT;
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../.env') });
dotenv_1.default.config();
const PORT = PASSENGER_PORT || process.env.PORT || 4000;
// Process-level error sinks to prevent cPanel crashes on socket drop
process.on('uncaughtException', (err) => {
    console.error('🛡️ [Process Guard] Uncaught Exception:', err?.code, err?.message || err);
    const isTransientSocketError = err?.code === 'ECONNRESET' ||
        err?.code === 'EPIPE' ||
        err?.code === 'ETIMEDOUT' ||
        err?.code === 'ECANCELED' ||
        err?.message?.includes('socket') ||
        err?.message?.includes('aborted');
    if (isTransientSocketError) {
        return;
    }
});
process.on('unhandledRejection', (reason) => {
    console.error('🛡️ [Process Guard] Unhandled Rejection:', reason?.code, reason?.message || reason);
});
const app = (0, express_1.default)();
app.set('trust proxy', 1);
// 1. ULTIMATE CORS FIX - Allow everything correctly with credentials
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        res.header('Access-Control-Allow-Origin', origin);
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Cookie, X-Idempotency-Key');
    res.header('Access-Control-Expose-Headers', 'Content-Disposition');
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Access-Control-Max-Age', '86400');
    // Disable HTTP/3 Alt-Svc to prevent QUIC UDP packet drop on slower networks / desktop hotspots
    res.header('Alt-Svc', 'clear');
    if (req.method === 'OPTIONS') {
        return res.status(200).send();
    }
    next();
});
app.use((0, cookie_parser_1.default)());
// Better Auth handler — MUST come before body parsers (which drain the stream)
const auth_1 = require("./lib/auth");
const auth_helper_1 = require("./lib/auth-helper");
const SKIPPED_AUTH_REQ_HEADERS = new Set([
    'host',
    'connection',
    'keep-alive',
    'transfer-encoding',
    'content-length',
    'content-encoding',
    'upgrade',
]);
app.all('/api/auth/*', async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
        res.header('Access-Control-Allow-Origin', origin);
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Cookie, X-Idempotency-Key');
    res.header('Access-Control-Expose-Headers', 'Content-Disposition');
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Access-Control-Max-Age', '86400');
    res.header('Alt-Svc', 'clear');
    if (req.method === 'OPTIONS') {
        return res.status(200).send();
    }
    try {
        // Construct standard Web Request with stable Better-Auth base URL
        const authBase = process.env.BETTER_AUTH_URL || 'https://api.coolstaffagency.com';
        const cleanUrl = req.originalUrl || req.url;
        const normalizedBase = authBase.replace(/\/$/, '');
        const fullUrl = `${normalizedBase}${cleanUrl}`;
        const authHost = new URL(normalizedBase).host;
        let body = undefined;
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            if (req.body && Object.keys(req.body).length > 0) {
                body = JSON.stringify(req.body);
            }
            else {
                const chunks = [];
                for await (const chunk of req) {
                    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
                }
                if (chunks.length > 0) {
                    body = Buffer.concat(chunks);
                }
            }
        }
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
            const lowerKey = key.toLowerCase();
            if (key.startsWith(':') || SKIPPED_AUTH_REQ_HEADERS.has(lowerKey) || value === undefined) {
                continue;
            }
            try {
                if (Array.isArray(value)) {
                    value.forEach((v) => headers.append(key, v));
                }
                else {
                    headers.set(key, value);
                }
            }
            catch {
                // Ignore malformed incoming header values cleanly
            }
        }
        headers.set('host', authHost);
        const webRequest = new Request(fullUrl, {
            method: req.method,
            headers,
            body,
            // @ts-ignore
            duplex: 'half',
        });
        const response = await auth_1.auth.handler(webRequest);
        // Bearer-token fallback for get-session on laptops where browsers block cookies
        if (req.method === 'GET' &&
            cleanUrl.split('?')[0].endsWith('/get-session') &&
            req.headers.authorization?.startsWith('Bearer ')) {
            const rawBuffer = response.body ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
            let parsedSession = null;
            try {
                const txt = rawBuffer.toString('utf8').trim();
                if (txt && txt !== 'null')
                    parsedSession = JSON.parse(txt);
            }
            catch { }
            if (!parsedSession?.user) {
                const bearerSession = await (0, auth_helper_1.getSession)(req).catch(() => null);
                if (bearerSession?.user) {
                    res.status(200);
                    return res.json(bearerSession);
                }
            }
            res.status(response.status);
            response.headers.forEach((value, key) => {
                const lowerKey = key.toLowerCase();
                if (lowerKey === 'transfer-encoding' ||
                    lowerKey === 'content-encoding' ||
                    lowerKey === 'content-length' ||
                    lowerKey === 'connection' ||
                    lowerKey === 'keep-alive' ||
                    lowerKey === 'alt-svc') {
                    return;
                }
                if (lowerKey === 'set-cookie') {
                    const rawSetCookie = response.headers.getSetCookie?.() || [value];
                    res.setHeader('Set-Cookie', rawSetCookie);
                }
                else {
                    res.setHeader(key, value);
                }
            });
            if (origin)
                res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Alt-Svc', 'clear');
            return res.send(rawBuffer);
        }
        res.status(response.status);
        const ignoredHeaders = new Set([
            'transfer-encoding',
            'content-encoding',
            'content-length',
            'connection',
            'keep-alive',
            'alt-svc',
        ]);
        response.headers.forEach((value, key) => {
            const lowerKey = key.toLowerCase();
            if (ignoredHeaders.has(lowerKey)) {
                return;
            }
            if (lowerKey === 'set-cookie') {
                const rawSetCookie = response.headers.getSetCookie?.() || [value];
                res.setHeader('Set-Cookie', rawSetCookie);
            }
            else {
                res.setHeader(key, value);
            }
        });
        if (origin) {
            res.setHeader('Access-Control-Allow-Origin', origin);
        }
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Max-Age', '86400');
        res.setHeader('Alt-Svc', 'clear');
        if (response.body) {
            const buffer = Buffer.from(await response.arrayBuffer());
            if (response.status >= 500 && buffer.length === 0) {
                return res.status(response.status).json({
                    code: 'AUTH_SERVER_ERROR',
                    message: 'Authentication service is temporarily unavailable. Please try again shortly.',
                });
            }
            return res.send(buffer);
        }
        if (response.status >= 500) {
            return res.status(response.status).json({
                code: 'AUTH_SERVER_ERROR',
                message: 'Authentication service is temporarily unavailable. Please try again shortly.',
            });
        }
        return res.end();
    }
    catch (err) {
        console.error('🔥 Better Auth Error:', err);
        return res.status(500).json({
            code: 'AUTH_SERVER_ERROR',
            message: 'Authentication service is temporarily unavailable. Please try again shortly.',
        });
    }
});
// Body parsers — AFTER auth handler
app.use(express_1.default.json({ limit: '80mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '80mb' }));
// Zero-dependency async Gzip compression for JSON API responses (> 1 KB)
// Reduces multi-MB candidate & CV lists by ~85-90% for low-bandwidth / high-latency networks.
app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip')) {
        return next();
    }
    const originalJson = res.json.bind(res);
    res.json = ((body) => {
        if (res.headersSent) {
            return res;
        }
        try {
            const jsonStr = JSON.stringify(body);
            if (!jsonStr || jsonStr.length < 1024) {
                return originalJson(body);
            }
            zlib_1.default.gzip(Buffer.from(jsonStr, 'utf8'), { level: 6 }, (err, compressed) => {
                if (err || res.headersSent) {
                    if (!res.headersSent)
                        originalJson(body);
                    return;
                }
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Content-Encoding', 'gzip');
                res.setHeader('Vary', 'Accept-Encoding');
                res.setHeader('Content-Length', String(compressed.length));
                res.end(compressed);
            });
            return res;
        }
        catch {
            return originalJson(body);
        }
    });
    next();
});
const idempotencyCache = new Map();
const idempotencyInFlight = new Map();
app.use(async (req, res, next) => {
    if (req.method !== 'POST')
        return next();
    const rawKey = req.headers['x-idempotency-key'];
    const keyStr = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!keyStr || keyStr.length > 128)
        return next();
    const cacheKey = `${req.originalUrl.split('?')[0]}:${keyStr}`;
    const now = Date.now();
    const cached = idempotencyCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        return res.status(cached.status).json(cached.body);
    }
    if (cached) {
        idempotencyCache.delete(cacheKey);
    }
    const inFlight = idempotencyInFlight.get(cacheKey);
    if (inFlight) {
        try {
            const result = await inFlight.promise;
            if (result && !res.headersSent) {
                return res.status(result.status).json(result.body);
            }
        }
        catch { }
        if (res.headersSent)
            return;
    }
    let resolveInFlight;
    const promise = new Promise((resolve) => {
        resolveInFlight = resolve;
    });
    idempotencyInFlight.set(cacheKey, { promise, resolve: resolveInFlight });
    let settled = false;
    const finalize = (val) => {
        if (settled)
            return;
        settled = true;
        idempotencyInFlight.delete(cacheKey);
        resolveInFlight(val);
    };
    const originalJson = res.json.bind(res);
    res.json = ((body) => {
        const status = res.statusCode || 200;
        if (status >= 200 && status < 300) {
            if (idempotencyCache.size >= 500) {
                const oldest = idempotencyCache.keys().next().value;
                if (oldest)
                    idempotencyCache.delete(oldest);
            }
            const entry = {
                status,
                body,
                expiresAt: Date.now() + 5 * 60 * 1000,
            };
            idempotencyCache.set(cacheKey, entry);
            finalize(entry);
        }
        else {
            finalize(null);
        }
        return originalJson(body);
    });
    res.on('close', () => finalize(null));
    next();
});
const crypto_1 = require("./lib/crypto");
// Static files
app.use('/uploads', express_1.default.static(path_1.default.join(process.cwd(), 'public/uploads'), {
    setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
}));
// UNBLOCKABLE ASSET PROXY (Fixes cPanel CORS issues)
app.get('/api/assets/*', (req, res) => {
    let assetPath = String(req.params[0] || '').split('?')[0];
    try {
        assetPath = decodeURIComponent(assetPath);
    }
    catch { }
    if (assetPath.startsWith('ENC-')) {
        assetPath = (0, crypto_1.decryptPath)(assetPath);
    }
    let cleanAssetPath = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (cleanAssetPath.startsWith('api/assets/')) {
        cleanAssetPath = cleanAssetPath.slice('api/assets/'.length);
    }
    const publicRoot = path_1.default.resolve(process.cwd(), 'public');
    const candidatePaths = [path_1.default.resolve(publicRoot, cleanAssetPath)];
    if (!cleanAssetPath.startsWith('uploads/')) {
        candidatePaths.push(path_1.default.resolve(publicRoot, 'uploads', cleanAssetPath));
    }
    const existingPath = candidatePaths.find((p) => p.startsWith(`${publicRoot}${path_1.default.sep}`) &&
        fs_1.default.existsSync(p) &&
        fs_1.default.statSync(p).isFile());
    if (existingPath) {
        const origin = req.headers.origin;
        res.setHeader('Access-Control-Allow-Origin', origin || '*');
        if (origin) {
            res.setHeader('Vary', 'Origin');
        }
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=31536000');
        const rawDownloadName = typeof req.query.downloadName === 'string' ? req.query.downloadName.trim() : '';
        if (rawDownloadName) {
            const actualExt = path_1.default.extname(existingPath);
            const baseSanitized = rawDownloadName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
            let safeDownloadName = baseSanitized || path_1.default.basename(existingPath);
            if (actualExt && !safeDownloadName.toLowerCase().endsWith(actualExt.toLowerCase())) {
                const stem = safeDownloadName.replace(/\.[a-zA-Z0-9]{2,5}$/, '');
                safeDownloadName = `${stem || path_1.default.basename(existingPath, actualExt)}${actualExt}`;
            }
            res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
            res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
        }
        return res.sendFile(existingPath);
    }
    res.status(404).send('Asset not found');
});
// Routes
const candidates_1 = __importDefault(require("./routes/candidates"));
const brokers_1 = __importDefault(require("./routes/brokers"));
const leaders_1 = __importDefault(require("./routes/leaders"));
const users_1 = __importDefault(require("./routes/users"));
const cv_1 = __importDefault(require("./routes/cv"));
const generated_cvs_1 = __importDefault(require("./routes/generated-cvs"));
const files_1 = __importDefault(require("./routes/files"));
const deployments_1 = __importDefault(require("./routes/deployments"));
const ocr_1 = __importDefault(require("./routes/ocr"));
const extract_1 = __importDefault(require("./routes/extract"));
const notifications_1 = __importDefault(require("./routes/notifications"));
const account_1 = __importDefault(require("./routes/account"));
const search_1 = __importDefault(require("./routes/search"));
const cron_1 = __importDefault(require("./routes/cron"));
const quick_registrations_1 = __importDefault(require("./routes/quick-registrations"));
const invoices_1 = __importDefault(require("./routes/invoices"));
const settings_1 = __importDefault(require("./routes/settings"));
const video_uploads_1 = __importDefault(require("./routes/video-uploads"));
const agency_1 = __importDefault(require("./routes/agency"));
const passports_1 = __importDefault(require("./routes/passports"));
app.use('/api/candidates', candidates_1.default);
app.use('/api/brokers', brokers_1.default);
app.use('/api/leaders', leaders_1.default);
app.use('/api/users', users_1.default);
app.use('/api/cv', cv_1.default);
app.use('/api/generated-cvs', generated_cvs_1.default);
app.use('/api/ocr', ocr_1.default);
app.use('/api/extract', extract_1.default);
app.use('/api/notifications', notifications_1.default);
app.use('/api/account', account_1.default);
app.use('/api/search', search_1.default);
app.use('/api/cron', cron_1.default);
app.use('/api/quick-registrations', quick_registrations_1.default);
app.use('/api/invoices', invoices_1.default);
app.use('/api/settings', settings_1.default);
app.use('/api/video-uploads', video_uploads_1.default);
app.use('/api/files', files_1.default);
app.use('/api/deployments', deployments_1.default);
app.use('/api/agency', agency_1.default);
app.use('/api/passports', passports_1.default);
// Root route & health check
app.get('/', (req, res) => {
    res.json({ message: 'API is running' });
});
app.get('/api', (req, res) => {
    res.json({ message: 'API is running' });
});
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'API is running' });
});
app.get('/api/health', async (_req, res) => {
    try {
        const { pool } = await Promise.resolve().then(() => __importStar(require('./db')));
        await pool.query('SELECT 1');
        return res.json({ status: 'ok', database: 'connected' });
    }
    catch (err) {
        console.error('❌ Database health check failed:', err?.code || err?.message || err);
        return res.status(503).json({
            status: 'degraded',
            database: 'disconnected',
            code: err?.code || 'DB_ERROR',
        });
    }
});
// Ensure unmatched /api/* routes always return JSON (never Express default HTML 404)
app.use('/api/*', (req, res) => {
    res.status(404).json({
        error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
});
// --- GLOBAL ERROR HANDLER ---
app.use((err, req, res, next) => {
    console.error('SERVER ERROR:', err);
    const origin = req.headers.origin;
    if (origin) {
        res.header('Access-Control-Allow-Origin', origin);
    }
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Alt-Svc', 'clear');
    res.status(500).json({
        error: 'Internal Server Error',
        message: err.message || 'Unknown error',
        code: err.code
    });
});
// Start server
const server = app.listen(PORT, async () => {
    console.log(`🚀 Server ready at http://localhost:${PORT}`);
    // Run database self-healing checks to inject missing tables/columns
    try {
        const { ensureDatabaseSchema } = await Promise.resolve().then(() => __importStar(require('./lib/db-healing')));
        await ensureDatabaseSchema();
    }
    catch (dbErr) {
        console.error('❌ Failed to run database self-healing check on startup:', dbErr);
    }
    // Startup database self-healing completed above
});
// Configure timeouts for slow low-network uploads without ECONNRESET drops
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 300000;
