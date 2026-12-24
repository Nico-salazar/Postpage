function App() {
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
          <div className="feed-empty">
            <div className="empty-icon" aria-hidden="true">✳</div>
            <h3>Estamos preparando el espacio</h3>
            <p>Muy pronto vas a encontrar aquí publicaciones e ideas de la comunidad.</p>
          </div>
        </section>
      </main>

      <footer className="footer"><span>postpage</span><span>Un espacio para compartir.</span></footer>
    </div>
  );
}

export default App;
