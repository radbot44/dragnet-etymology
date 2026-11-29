import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function readScanManifest(publicDir) {
  const manifestPath = path.join(publicDir, 'data', 'r2-scan-manifest.json');
  return fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) : {};
}

export function scanFingerprint(hostedPath, publicDir, scanHashCache, manifest = readScanManifest(publicDir)) {
  const relativePath = hostedPath.replace(/^\/+/, '');
  const manifestDigest = manifest['/' + relativePath]?.sha256;
  if (typeof manifestDigest === 'string' && /^[a-f0-9]{64}$/i.test(manifestDigest)) {
    return manifestDigest.toLowerCase();
  }

  const fullPath = path.resolve(publicDir, relativePath);
  const cached = scanHashCache.get(fullPath);
  if (cached) return cached;
  if (!fs.existsSync(fullPath)) return `missing:${hostedPath}`;

  const digest = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
  scanHashCache.set(fullPath, digest);
  return digest;
}
