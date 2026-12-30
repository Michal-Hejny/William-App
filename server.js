'use strict';

const express = require('express');
const path = require('path');

const app = express();
const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Block access to internal config, rules, git metadata, and tests
const BLOCKED_PREFIXES = [
  '/.git',
  '/.env',
  '/.firebaserc',
  '/.gcloudignore',
  '/.gitignore',
  '/firestore.rules',
  '/firebase-blueprint.json',
  '/eslint.config.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/server.js',
  '/node_modules',
  '/test'
];

app.use((req, res, next) => {
  const cleanPath = decodeURIComponent(req.path || '/').toLowerCase();
  if (
    BLOCKED_PREFIXES.some(prefix => cleanPath === prefix || cleanPath.startsWith(prefix + '/')) ||
    cleanPath.includes('..')
  ) {
    res.status(404).end();
    return;
  }
  next();
});

app.get('/healthz', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/data', express.static(path.join(ROOT_DIR, 'data'), { maxAge: '5m' }));
app.use('/js', express.static(path.join(ROOT_DIR, 'js'), { maxAge: '5m' }));
app.use('/dist', express.static(path.join(ROOT_DIR, 'dist'), { maxAge: '5m' }));

const ALLOWED_ROOT_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/icon.svg', 'icon.svg'],
  ['/manifest.webmanifest', 'manifest.webmanifest']
]);

app.get('*', (req, res) => {
  const mappedFile = ALLOWED_ROOT_FILES.get(req.path);
  if (mappedFile) {
    res.sendFile(path.join(ROOT_DIR, mappedFile));
    return;
  }
  // Ignore missing static assets instead of returning HTML
  if (/\.(js|css|json|svg|png|jpg|jpeg|webp|ico|webmanifest|map)$/i.test(req.path)) {
    res.status(404).end();
    return;
  }
  res.sendFile(path.join(ROOT_DIR, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Server ready at http://localhost:${PORT}`);
  });
}

module.exports = app;
