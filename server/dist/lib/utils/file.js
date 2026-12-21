"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.streamFile = streamFile;
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const mime_types_1 = __importDefault(require("mime-types"));
/**
 * Streams a file from the server's public directory with appropriate
 * Content-Type and Content-Disposition headers to force download.
 *
 * @param res Express response object
 * @param filePath Absolute path to the file to be streamed
 */
function streamFile(res, filePath, downloadName) {
    if (!fs_1.default.existsSync(filePath)) {
        res.status(404).send('File not found');
        return;
    }
    const mimeType = mime_types_1.default.lookup(filePath) || 'application/octet-stream';
    const fallbackName = path_1.default.basename(filePath);
    const actualExt = path_1.default.extname(filePath);
    let safeName = downloadName
        ? downloadName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || fallbackName
        : fallbackName;
    if (downloadName && actualExt && !safeName.toLowerCase().endsWith(actualExt.toLowerCase())) {
        const stem = safeName.replace(/\.[a-zA-Z0-9]{2,5}$/, '');
        safeName = `${stem || path_1.default.basename(filePath, actualExt)}${actualExt}`;
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.sendFile(filePath);
}
