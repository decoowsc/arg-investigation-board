function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div>
            <h1>ARG Investigation Board</h1>
            <p>ARG調査を、ひとつのキャンバスに。</p>
          </div>
        </div>
        <span className="version-label">EARLY DEVELOPMENT</span>
      </header>

      <section className="welcome-panel">
        <div className="welcome-icon" aria-hidden="true">⌘</div>
        <p className="eyebrow">INVESTIGATION WORKSPACE</p>
        <h2>調査ボードを準備しています</h2>
        <p className="welcome-description">
          ここにARGプロジェクトの一覧と、自由に配置できる調査キャンバスを実装していきます。
        </p>
        <div className="progress-track" aria-label="開発準備中">
          <span />
        </div>
        <p className="status-note">Phase 1 · 基礎構造の構築中</p>
      </section>

      <footer className="app-footer">
        <span>ARG Investigation Board</span>
        <span>Local-first · Private by design</span>
      </footer>
    </main>
  );
}

export default App;