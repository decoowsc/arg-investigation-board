import { useEffect, useState, type FormEvent } from "react";
import { db } from "../db/database";
import { useProjectStore } from "../stores/projectStore";
import CanvasWorkspace from "./CanvasWorkspace";

function App() {
  const {
    projects,
    activeProjectId,
    isLoading,
    error,
    loadProjects,
    createProject,
    renameProject,
    deleteProject,
    selectProject,
  } = useProjectStore();
  const [newProjectName, setNewProjectName] = useState("");
  const [showCanvas, setShowCanvas] = useState(false);
  const [canvasRouteLoaded, setCanvasRouteLoaded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const activeProject = projects.find((project) => project.id === activeProjectId);

  useEffect(() => {
    void loadProjects();
    void db.appSettings.get("darkMode").then((setting) => setDarkMode(setting?.value === "true"));
  }, [loadProjects]);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    void db.appSettings.put({ key: "darkMode", value: String(next) });
  };

  useEffect(() => {
    if (isLoading || canvasRouteLoaded || !activeProjectId) return;
    let cancelled = false;
    void (async () => {
      try {
        const savedRoute = await db.appSettings.get("activeCanvasProjectId");
        if (!cancelled && savedRoute?.value === activeProjectId) setShowCanvas(true);
      } finally {
        if (!cancelled) setCanvasRouteLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoading, activeProjectId, canvasRouteLoaded]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await createProject(newProjectName);
    if (!useProjectStore.getState().error) setNewProjectName("");
    setShowCanvas(false);
  };

  const handleRename = async (id: string, currentName: string) => {
    const nextName = window.prompt("新しいプロジェクト名を入力してください。", currentName);
    if (nextName === null) return;
    await renameProject(id, nextName);
  };

  const handleDelete = async (id: string, name: string) => {
    const confirmed = window.confirm(
      `「${name}」を削除しますか？\nこの操作は取り消せません。`,
    );
    if (confirmed) {
      await deleteProject(id);
      if (id === activeProjectId) await db.appSettings.delete("activeCanvasProjectId");
      setShowCanvas(false);
    }
  };

  if (showCanvas && activeProject) {
    return (
      <CanvasWorkspace
        projectId={activeProject.id}
        projectName={activeProject.name}
        onBack={() => {
          void db.appSettings.delete("activeCanvasProjectId");
          setShowCanvas(false);
        }}
      />
    );
  }

  return (
    <main className={`app-shell${darkMode ? " theme-dark" : ""}`}>
      <header className="app-header">
        <a className="brand" href="#home" aria-label="ARG Investigation Board ホーム">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div>
            <h1>ARG Investigation Board</h1>
            <p>ARG調査を、ひとつのキャンバスに。</p>
          </div>
        </a>
        <div className="app-header-actions">
          <button className="theme-toggle-button" type="button" onClick={toggleDarkMode}>{darkMode ? "☀ ライト" : "☾ ダーク"}</button>
          <span className="version-label">EARLY DEVELOPMENT · PHASE 2</span>
        </div>
      </header>

      <section className="workspace">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR WORKSPACE</p>
            <h2>プロジェクト</h2>
            <p className="section-description">ARGごとに調査データを分けて管理できます。</p>
          </div>
          <span className="project-count">{projects.length} PROJECT{projects.length === 1 ? "" : "S"}</span>
        </div>

        <form className="create-project" onSubmit={handleCreate}>
          <label className="sr-only" htmlFor="new-project-name">新しいプロジェクト名</label>
          <input
            id="new-project-name"
            value={newProjectName}
            onChange={(event) => setNewProjectName(event.target.value)}
            placeholder="新しいARGプロジェクト名"
            maxLength={80}
          />
          <button type="submit" disabled={!newProjectName.trim()}>＋ 新規作成</button>
        </form>

        {error && <p className="error-message" role="alert">{error}</p>}

        {isLoading ? (
          <div className="empty-state"><p>プロジェクトを読み込んでいます…</p></div>
        ) : projects.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">＋</div>
            <h3>最初の調査プロジェクトを作成しましょう</h3>
            <p>上の入力欄からプロジェクトを作成できます。データはこのブラウザ内に保存されます。</p>
          </div>
        ) : (
          <div className="project-grid">
            {projects.map((project) => {
              const isActive = project.id === activeProjectId;
              return (
                <article className={`project-card${isActive ? " is-active" : ""}`} key={project.id}>
                  <button
                    className="project-main"
                    type="button"
                    onClick={() => void selectProject(project.id)}
                    aria-pressed={isActive}
                  >
                    <span className="project-card-icon" aria-hidden="true">▤</span>
                    <span className="project-card-copy">
                      <strong>{project.name}</strong>
                      <small>作成日：{new Date(project.createdAt).toLocaleDateString("ja-JP")}</small>
                    </span>
                    {isActive && <span className="active-label">選択中</span>}
                  </button>
                  <div className="project-actions">
                    <button type="button" onClick={() => void handleRename(project.id, project.name)}>名前を変更</button>
                    <button className="delete-button" type="button" onClick={() => void handleDelete(project.id, project.name)}>削除</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {activeProject && (
          <section className="selected-project">
            <div className="selected-project-mark" aria-hidden="true">A</div>
            <div>
              <p className="eyebrow">CURRENT PROJECT</p>
              <h3>{activeProject.name}</h3>
              <p>このプロジェクト専用の調査キャンバスを開けます。</p>
            </div>
            <button className="open-canvas-button" type="button" onClick={() => {
                void db.appSettings.put({ key: "activeCanvasProjectId", value: activeProject.id });
                setShowCanvas(true);
              }}>
              キャンバスを開く →
            </button>
          </section>
        )}
      </section>

      <footer className="app-footer">
        <span>ARG Investigation Board</span>
        <span>Local-first · Private by design</span>
      </footer>
    </main>
  );
}

export default App;
