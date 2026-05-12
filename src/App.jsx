import { useMemo, useState } from 'react';
import './App.css';

const DEFAULT_URL = import.meta.env.VITE_DEFAULT_TARGET_URL || 'https://example.com';

function Section({ title, count, children }) {
  return (
    <section className="result-section">
      <div className="section-title-row">
        <h3>{title}</h3>
        {typeof count === 'number' && <span className="pill">{count}</span>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }) {
  return <p className="empty">{children}</p>;
}

export default function App() {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const apiUrl = useMemo(() => {
    return `/api/scrape?url=${encodeURIComponent(url)}`;
  }, [url]);

  async function scrapeWebsite(event) {
    event?.preventDefault();

    setLoading(true);
    setError(null);
    setData(null);

    try {
      const res = await fetch(apiUrl);
      const contentType = res.headers.get('content-type') || '';

      if (!contentType.includes('application/json')) {
        throw new Error('Backend did not return JSON. Check that /api/scrape is above express.static().');
      }

      const json = await res.json();

      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Request failed with HTTP ${res.status}`);
      }

      setData(json);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <div className="grid-bg" aria-hidden="true" />

      <main className="container">
        <header className="hero">
          <span className="tag">vite · react · express · railway · cheerio</span>
          <h1>Railway Web Scraper</h1>
          <p className="subtitle">
            Enter a public URL. The Express backend fetches the HTML, Cheerio parses it,
            and this React page shows extracted title, headings, links, images, paragraphs,
            and article-like blocks.
          </p>
        </header>

        <form className="scrape-card" onSubmit={scrapeWebsite}>
          <label htmlFor="target-url">Target URL</label>
          <div className="input-row">
            <input
              id="target-url"
              value={url}
              onChange={event => setUrl(event.target.value)}
              placeholder="https://example.com"
              autoComplete="url"
            />
            <button type="submit" disabled={loading || !url.trim()}>
              {loading ? 'Scraping...' : 'Scrape'}
            </button>
          </div>
          <p className="hint">
            API endpoint: <code>{apiUrl}</code>
          </p>
        </form>

        {error && (
          <div className="error-card">
            <strong>Error</strong>
            <p>{error}</p>
          </div>
        )}

        {data && (
          <div className="results">
            <div className="summary-card">
              <div>
                <span className="summary-label">Title</span>
                <h2>{data.title || '(No title found)'}</h2>
              </div>
              <div className="summary-grid">
                <div>
                  <span>Status</span>
                  <strong>{data.status}</strong>
                </div>
                <div>
                  <span>Links</span>
                  <strong>{data.counts?.links ?? 0}</strong>
                </div>
                <div>
                  <span>Headings</span>
                  <strong>{data.counts?.headings ?? 0}</strong>
                </div>
                <div>
                  <span>Articles</span>
                  <strong>{data.counts?.articles ?? 0}</strong>
                </div>
              </div>
              <p className="meta">
                Requested: <a href={data.requestedUrl} target="_blank" rel="noreferrer">{data.requestedUrl}</a>
              </p>
              <p className="meta">
                Final URL: <a href={data.finalUrl} target="_blank" rel="noreferrer">{data.finalUrl}</a>
              </p>
              {data.description && <p className="description">{data.description}</p>}
            </div>

            <Section title="Headings" count={data.headings?.length || 0}>
              {!data.headings?.length ? (
                <Empty>No headings found.</Empty>
              ) : (
                <div className="list">
                  {data.headings.map((item, index) => (
                    <div className="row" key={`${item.tag}-${index}`}>
                      <span className="small-pill">{item.tag}</span>
                      <span>{item.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Article-like blocks" count={data.articles?.length || 0}>
              {!data.articles?.length ? (
                <Empty>No article-like blocks found. Customize selectors in server/index.js for your target website.</Empty>
              ) : (
                <div className="cards-grid">
                  {data.articles.map((item, index) => (
                    <article className="mini-card" key={index}>
                      <h4>{item.title || '(No title)'}</h4>
                      {item.summary && <p>{item.summary}</p>}
                      {item.href && (
                        <a href={item.href} target="_blank" rel="noreferrer">
                          Open link
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Links" count={data.links?.length || 0}>
              {!data.links?.length ? (
                <Empty>No links found.</Empty>
              ) : (
                <div className="list compact">
                  {data.links.map((item, index) => (
                    <a className="row link-row" href={item.href} target="_blank" rel="noreferrer" key={`${item.href}-${index}`}>
                      <span>{item.text || item.href}</span>
                      <small>{item.href}</small>
                    </a>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Paragraph preview" count={data.paragraphs?.length || 0}>
              {!data.paragraphs?.length ? (
                <Empty>No paragraph text found.</Empty>
              ) : (
                <div className="paragraphs">
                  {data.paragraphs.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Images" count={data.images?.length || 0}>
              {!data.images?.length ? (
                <Empty>No images found.</Empty>
              ) : (
                <div className="image-grid">
                  {data.images.map((image, index) => (
                    <a href={image.src} target="_blank" rel="noreferrer" className="image-card" key={`${image.src}-${index}`}>
                      <span>{image.alt || 'image'}</span>
                      <small>{image.src}</small>
                    </a>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Raw JSON">
              <pre className="output">{JSON.stringify(data, null, 2)}</pre>
            </Section>
          </div>
        )}

        <footer className="footer">
          <a href="/api/health" target="_blank" rel="noreferrer">/api/health</a>
          <span>·</span>
          <a href="/api/hello" target="_blank" rel="noreferrer">/api/hello</a>
          <span>·</span>
          <span>Customize selectors in <code>server/index.js</code></span>
        </footer>
      </main>
    </div>
  );
}
