import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import dns from 'dns/promises';
import net from 'net';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, '..', 'dist');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

// -----------------------------------------------------------------------------
// Safety helpers for server-side scraping
// Prevents users from using your public Railway app to request private/internal IPs.
// -----------------------------------------------------------------------------
function isPrivateIp(address) {
  if (!address) return true;

  if (address.startsWith('::ffff:')) {
    address = address.replace('::ffff:', '');
  }

  const version = net.isIP(address);

  if (version === 4) {
    const parts = address.split('.').map(Number);
    const [a, b] = parts;

    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  if (version === 6) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    );
  }

  return true;
}

function parseTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Missing url parameter');
  }

  const targetUrl = new URL(rawUrl.trim());

  if (!['http:', 'https:'].includes(targetUrl.protocol)) {
    throw new Error('Only http and https URLs are allowed');
  }

  const blockedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '::1'
  ]);

  if (blockedHosts.has(targetUrl.hostname)) {
    throw new Error('Localhost/private targets are not allowed');
  }

  return targetUrl;
}

async function assertPublicHostname(hostname) {
  const records = await dns.lookup(hostname, { all: true });

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Private/internal IP targets are not allowed');
    }
  }
}

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absoluteUrl(href, baseUrl) {
  if (!href) return null;
  try {
    return new URL(href, baseUrl).href;
  } catch {
    return href;
  }
}

async function fetchHtml(targetUrl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(targetUrl.href, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; railway-web-scraper/1.0; +https://railway.app)',
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9,zh-HK;q=0.8,zh;q=0.7'
      }
    });

    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      const bodyPreview = await response.text().catch(() => '');
      const error = new Error(`Target returned HTTP ${response.status}`);
      error.statusCode = response.status;
      error.details = bodyPreview.slice(0, 300);
      throw error;
    }

    const html = await response.text();
    return {
      html,
      status: response.status,
      contentType,
      finalUrl: response.url || targetUrl.href
    };
  } finally {
    clearTimeout(timeout);
  }
}

function extractGenericPageData(html, pageUrl) {
  const $ = cheerio.load(html);

  const title = cleanText($('title').first().text());
  const description = cleanText($('meta[name="description"]').attr('content'));

  const headings = $('h1, h2, h3')
    .slice(0, 40)
    .map((_, el) => ({
      tag: el.tagName.toLowerCase(),
      text: cleanText($(el).text())
    }))
    .get()
    .filter(item => item.text);

  const links = $('a[href]')
    .slice(0, 80)
    .map((_, el) => {
      const text = cleanText($(el).text());
      const href = absoluteUrl($(el).attr('href'), pageUrl);
      return { text: text || href, href };
    })
    .get()
    .filter(item => item.href);

  const images = $('img[src]')
    .slice(0, 40)
    .map((_, el) => ({
      alt: cleanText($(el).attr('alt')),
      src: absoluteUrl($(el).attr('src'), pageUrl)
    }))
    .get()
    .filter(item => item.src);

  const paragraphs = $('p')
    .slice(0, 30)
    .map((_, el) => cleanText($(el).text()))
    .get()
    .filter(text => text.length >= 30);

  // Best-effort article/news extraction. You can customize these selectors later.
  const articles = $('article, .article, .news-item, .story-item, [data-testid="storyitem"]')
    .slice(0, 30)
    .map((_, el) => {
      const node = $(el);
      const articleTitle = cleanText(node.find('h1, h2, h3, a').first().text());
      const articleHref = absoluteUrl(node.find('a[href]').first().attr('href'), pageUrl);
      const summary = cleanText(node.find('p').first().text());
      return {
        title: articleTitle,
        href: articleHref,
        summary
      };
    })
    .get()
    .filter(item => item.title || item.href || item.summary);

  return {
    title,
    description,
    headings,
    links,
    images,
    paragraphs,
    articles,
    counts: {
      headings: headings.length,
      links: links.length,
      images: images.length,
      paragraphs: paragraphs.length,
      articles: articles.length
    }
  };
}

// -----------------------------------------------------------------------------
// API routes — must be registered BEFORE express.static and the SPA fallback.
// -----------------------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.set('cache-control', 'no-store');
  res.json({
    ok: true,
    service: 'railway-web-scraper',
    uptime: process.uptime(),
    node: process.version,
    at: new Date().toISOString()
  });
});

app.get('/api/hello', (req, res) => {
  res.set('cache-control', 'no-store');
  res.json({
    message: 'Hello from Railway Web Scraper',
    timestamp: new Date().toISOString(),
    region: process.env.RAILWAY_REGION || 'local',
    deployment: process.env.RAILWAY_DEPLOYMENT_ID || 'local'
  });
});

app.get('/api/scrape', async (req, res) => {
  res.set('cache-control', 'no-store');

  try {
    const rawUrl = String(req.query.url || '').trim();
    const targetUrl = parseTargetUrl(rawUrl);

    await assertPublicHostname(targetUrl.hostname);

    const fetched = await fetchHtml(targetUrl);
    const extracted = extractGenericPageData(fetched.html, fetched.finalUrl);

    res.json({
      ok: true,
      requestedUrl: targetUrl.href,
      finalUrl: fetched.finalUrl,
      status: fetched.status,
      contentType: fetched.contentType,
      scrapedAt: new Date().toISOString(),
      ...extracted
    });
  } catch (error) {
    const status = Number(error.statusCode || 400);
    res.status(status >= 400 && status < 600 ? status : 400).json({
      ok: false,
      error: error.name === 'AbortError' ? 'Target request timed out' : error.message,
      details: error.details || undefined
    });
  }
});

app.post('/api/scrape', async (req, res) => {
  res.set('cache-control', 'no-store');

  try {
    const rawUrl = String(req.body?.url || '').trim();
    const targetUrl = parseTargetUrl(rawUrl);

    await assertPublicHostname(targetUrl.hostname);

    const fetched = await fetchHtml(targetUrl);
    const extracted = extractGenericPageData(fetched.html, fetched.finalUrl);

    res.json({
      ok: true,
      requestedUrl: targetUrl.href,
      finalUrl: fetched.finalUrl,
      status: fetched.status,
      contentType: fetched.contentType,
      scrapedAt: new Date().toISOString(),
      ...extracted
    });
  } catch (error) {
    const status = Number(error.statusCode || 400);
    res.status(status >= 400 && status < 600 ? status : 400).json({
      ok: false,
      error: error.name === 'AbortError' ? 'Target request timed out' : error.message,
      details: error.details || undefined
    });
  }
});

// Keep unknown /api/* requests as JSON errors instead of returning React HTML.
app.use('/api', (req, res) => {
  res.status(404).json({
    ok: false,
    error: `API route not found: ${req.method} ${req.originalUrl}`
  });
});

// -----------------------------------------------------------------------------
// Static files from Vite build
// -----------------------------------------------------------------------------
app.use(express.static(distDir));

// -----------------------------------------------------------------------------
// SPA fallback — any non-API, non-static GET serves index.html.
// -----------------------------------------------------------------------------
app.use((req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Listening on 0.0.0.0:${PORT}`);
});
