import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { SUPABASE_URL, SUPABASE_KEY } from './js/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));

const bibleCache = new Map();
const BIBLE_CACHE_TTL_MS = 10 * 60 * 1000;

app.post('/api/bible', async (req, res) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return res.status(400).json({ error: 'Invalid Bible request payload.' });
  }

  const cacheKey = JSON.stringify(payload);
  const cached = bibleCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.status(200).json(cached.data);
  }

  try {
    const upstream = await fetch(`${SUPABASE_URL}/functions/v1/bible`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return res.status(502).json({ error: 'The Bible service returned an invalid response.' });
    }

    if (upstream.ok) {
      if (bibleCache.size > 200) bibleCache.clear();
      bibleCache.set(cacheKey, { data, expiresAt: Date.now() + BIBLE_CACHE_TTL_MS });
    }

    return res.status(upstream.status).json(data);
  } catch (error) {
    return res.status(502).json({ error: error?.message || 'Unable to reach Bible service.' });
  }
});

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (/\.(png|jpe?g|webp|svg|woff2?|ico)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Daily Word static server running at http://0.0.0.0:${PORT}`);
});
