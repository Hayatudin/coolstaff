import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import mime from 'mime-types';

/**
 * Streams a file from the server's public directory with appropriate
 * Content-Type and Content-Disposition headers to force download.
 *
 * @param res Express response object
 * @param filePath Absolute path to the file to be streamed
 */
export function streamFile(res: Response, filePath: string, downloadName?: string) {
  if (!fs.existsSync(filePath)) {
    res.status(404).send('File not found');
    return;
  }

  const mimeType = mime.lookup(filePath) || 'application/octet-stream';
  const fallbackName = path.basename(filePath);
  const actualExt = path.extname(filePath);
  let safeName = downloadName
    ? downloadName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || fallbackName
    : fallbackName;
  if (downloadName && actualExt && !safeName.toLowerCase().endsWith(actualExt.toLowerCase())) {
    const stem = safeName.replace(/\.[a-zA-Z0-9]{2,5}$/, '');
    safeName = `${stem || path.basename(filePath, actualExt)}${actualExt}`;
  }

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.sendFile(filePath);
}
