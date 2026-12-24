import { useCallback, useEffect, useState } from 'react';

interface PostPreview {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  author: string;
}

interface PostPage {
  items: PostPreview[];
  nextCursor: string | null;
}

function App() {
  const [posts, setPosts] = useState<PostPreview[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPosts = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '10' });
      if (cursor) params.set('cursor', cursor);
      const response = await fetch(`/api/posts?${params.toString()}`);
      if (!response.ok) throw new Error('No pudimos cargar las publicaciones.');
      const page = await response.json() as PostPage;
      setPosts((current) => cursor ? [...current, ...page.items] : page.items);
      setNextCursor(page.nextCursor);
    } catch {
      setError('No pudimos cargar las publicaciones. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Postpage, inicio">
          <span className="brand-mark">p.</span>
          <span>postpage</span>
        </a>
        <div className="topbar-actions">
          <button className="button button-quiet" type="button" disabled>Iniciar sesión</button>
          <button className="button button-dark" type="button" disabled>Crear cuenta</button>
        </div>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> Un lugar para las buenas ideas</span>
            <h1 id="hero-title">Las ideas crecen<br /><span>cuando se comparten.</span></h1>
            <p>Descubre conversaciones, comparte lo que sabes y encuentra tu próxima inspiración.</p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="art-card art-card-back"><span>una idea</span><i>✳</i></div>
            <div className="art-card art-card-front"><span>puede llegar<br />muy lejos</span><b>↗</b></div>
            <span className="art-spark spark-one">✳</span>
            <span className="art-spark spark-two">✦</span>
          </div>
        </section>

        <section className="feed-section" aria-labelledby="feed-title">
          <div className="section-heading">
            <div>
              <span className="eyebrow">LA COMUNIDAD</span>
              <h2 id="feed-title">Conversaciones recientes</h2>
            </div>
            <button className="sort-button" type="button" disabled>Más recientes <span>⌄</span></button>
          </div>
          {loading && posts.length === 0 && <div className="feed-empty" role="status">Cargando publicaciones…</div>}
          {error && <div className="feed-empty" role="alert"><p>{error}</p><button className="button button-dark" type="button" onClick={() => void loadPosts()}>Reintentar</button></div>}
          {!loading && !error && posts.length === 0 && <div className="feed-empty"><div className="empty-icon" aria-hidden="true">✳</div><h3>Aún no hay publicaciones</h3><p>Cuando la comunidad comparta sus ideas, las vas a encontrar aquí.</p></div>}
          {posts.length > 0 && <div className="post-list" aria-live="polite">
            {posts.map((post) => <article className="post-card" key={post.id}>
              <div className="post-meta"><span className="avatar" aria-hidden="true">{post.author.slice(0, 1).toUpperCase()}</span><span>{post.author}</span><span className="meta-dot">·</span><time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</time></div>
              <h3>{post.title}</h3>
              <p>{post.content}</p>
            </article>)}
            {nextCursor && <button className="load-more" type="button" disabled={loading} onClick={() => void loadPosts(nextCursor)}>{loading ? 'Cargando…' : 'Ver más publicaciones'}</button>}
          </div>}
        </section>
      </main>

      <footer className="footer"><span>postpage</span><span>Un espacio para compartir.</span></footer>
    </div>
  );
}

export default App;
