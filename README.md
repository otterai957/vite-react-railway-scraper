# Vite React Railway Web Scraper

This is a deploy-ready **React + Express + Railway** web scraping starter.

It gives you:

- React frontend UI
- Express backend API
- `/api/scrape` endpoint
- Cheerio HTML parser
- Railway deployment config
- Same domain for frontend and backend

---

## Architecture

```text
Browser
  ↓
React UI /
  ↓ fetch('/api/scrape?url=...')
Express backend /api/scrape
  ↓
Fetch target website HTML
  ↓
Cheerio parses title/headings/links/images/articles
  ↓
JSON result returns to React
```

---

## File structure

```text
vite-react-railway-scraper/
├── .env.example
├── .gitignore
├── README.md
├── index.html
├── package.json
├── railway.json
├── vite.config.js
├── server/
│   └── index.js
└── src/
    ├── App.css
    ├── App.jsx
    ├── index.css
    └── main.jsx
```

---

## Local test

```bash
npm install
npm run build
PORT=3000 npm start
```

Open:

```text
http://localhost:3000
```

Test API:

```bash
curl "http://localhost:3000/api/health"
curl "http://localhost:3000/api/scrape?url=https%3A%2F%2Fexample.com"
```

---

## Development mode

Open two terminals.

Terminal 1:

```bash
npm run dev:server
```

Terminal 2:

```bash
npm run dev
```

Open:

```text
http://localhost:5173
```

Vite proxies `/api/*` to Express on port `3000`.

---

## Deploy to Railway

Push to GitHub:

```bash
git init
git add -A
git commit -m "initial railway web scraper"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/YOUR_REPO.git
git push -u origin main
```

Then in Railway:

```text
New Project → Deploy from GitHub Repo → Select your repo
```

Railway will use:

```text
npm install
npm run build
npm start
```

Healthcheck:

```text
/api/health
```

---

## Main API

### GET /api/scrape

Example:

```text
/api/scrape?url=https%3A%2F%2Fexample.com
```

Response shape:

```json
{
  "ok": true,
  "requestedUrl": "https://example.com/",
  "finalUrl": "https://example.com/",
  "status": 200,
  "contentType": "text/html",
  "title": "Example Domain",
  "description": "",
  "headings": [],
  "links": [],
  "images": [],
  "paragraphs": [],
  "articles": [],
  "counts": {
    "headings": 0,
    "links": 0,
    "images": 0,
    "paragraphs": 0,
    "articles": 0
  }
}
```

### POST /api/scrape

```bash
curl -X POST "http://localhost:3000/api/scrape" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}'
```

---

## Where to customize scraping logic

Edit:

```text
server/index.js
```

Look for:

```js
function extractGenericPageData(html, pageUrl) {
  const $ = cheerio.load(html);
  ...
}
```

Generic selectors included:

```js
$('title')
$('meta[name="description"]')
$('h1, h2, h3')
$('a[href]')
$('img[src]')
$('p')
$('article, .article, .news-item, .story-item, [data-testid="storyitem"]')
```

For a specific website, inspect the HTML and replace/add selectors.

Example:

```js
const articles = $('.news-card')
  .map((_, el) => ({
    title: $(el).find('.news-title').text().trim(),
    href: new URL($(el).find('a').attr('href'), pageUrl).href
  }))
  .get();
```

---

## Important notes

This project is for **static HTML scraping**.

It works well for pages where useful data is already inside the HTML response.

If the target website uses heavy JavaScript rendering, Cheerio may not see the final content. For that case, use Playwright later.

Also respect each target website's terms of service, robots.txt, rate limits, and copyright rules.
