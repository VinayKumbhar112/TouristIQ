import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const PORT = Number(process.env.PORT ?? 3000);
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const INDEX_FILE = path.join(DIST_DIR, 'index.html');

if (!fs.existsSync(INDEX_FILE)) {
  console.log('Building Expo web bundle into dist/...');
  execSync('npx expo export --platform web --output-dir dist', {
    stdio: 'inherit',
  });
}

const app = express();

app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true, app: 'touristiq-tourist' });
});

app.use(express.static(DIST_DIR));

// SPA fallback for Expo Router web routes
app.use((_req, res) => {
  res.sendFile(INDEX_FILE);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`TouristIQ Tourist web preview listening on http://0.0.0.0:${PORT}`);
});
