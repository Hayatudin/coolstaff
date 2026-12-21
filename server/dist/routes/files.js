"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const path_1 = __importDefault(require("path"));
const file_1 = require("../lib/utils/file");
const crypto_1 = require("../lib/crypto");
// Files are stored under the public/uploads directory
// The route expects a relative path (e.g., 'candidate/12345/document.pdf')
// or an encrypted ENC-... token, and resolves it safely inside the uploads folder.
const router = express_1.default.Router();
router.get('/:file(*)', (req, res) => {
    let rawFile = String(req.params.file || '').split('?')[0];
    try {
        rawFile = decodeURIComponent(rawFile);
    }
    catch { }
    if (rawFile.startsWith('ENC-')) {
        rawFile = (0, crypto_1.decryptPath)(rawFile);
    }
    // Clean path: replace backslashes and remove leading slashes
    let cleanPath = rawFile.replace(/\\/g, '/').replace(/^\/+/, '');
    // Strip 'uploads/' if present to avoid duplication
    if (cleanPath.startsWith('uploads/')) {
        cleanPath = cleanPath.substring(8);
    }
    // Prevent directory traversal attacks
    cleanPath = path_1.default.normalize(cleanPath).replace(/^\.\.[/\\]/, '');
    const uploadsRoot = path_1.default.resolve(process.cwd(), 'public', 'uploads');
    const fullPath = path_1.default.resolve(uploadsRoot, cleanPath);
    if (!fullPath.startsWith(`${uploadsRoot}${path_1.default.sep}`)) {
        return res.status(403).send('Forbidden');
    }
    const downloadName = typeof req.query.downloadName === 'string' ? req.query.downloadName.trim() : undefined;
    (0, file_1.streamFile)(res, fullPath, downloadName);
});
exports.default = router;
