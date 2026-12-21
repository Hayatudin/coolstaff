import express, { Request, Response } from 'express';
import path from 'path';
import { streamFile } from '../lib/utils/file';
import { decryptPath } from '../lib/crypto';

// Files are stored under the public/uploads directory
// The route expects a relative path (e.g., 'candidate/12345/document.pdf')
// or an encrypted ENC-... token, and resolves it safely inside the uploads folder.

const router = express.Router();

router.get('/:file(*)', (req: Request, res: Response) => {
  let rawFile = String(req.params.file || '').split('?')[0];
  try {
    rawFile = decodeURIComponent(rawFile);
  } catch {}

  if (rawFile.startsWith('ENC-')) {
    rawFile = decryptPath(rawFile);
  }

  // Clean path: replace backslashes and remove leading slashes
  let cleanPath = rawFile.replace(/\\/g, '/').replace(/^\/+/, '');

  // Strip 'uploads/' if present to avoid duplication
  if (cleanPath.startsWith('uploads/')) {
    cleanPath = cleanPath.substring(8);
  }

  // Prevent directory traversal attacks
  cleanPath = path.normalize(cleanPath).replace(/^\.\.[/\\]/, '');

  const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
  const fullPath = path.resolve(uploadsRoot, cleanPath);
  if (!fullPath.startsWith(`${uploadsRoot}${path.sep}`)) {
    return res.status(403).send('Forbidden');
  }

  const downloadName = typeof req.query.downloadName === 'string' ? req.query.downloadName.trim() : undefined;
  streamFile(res, fullPath, downloadName);
});

export default router;
