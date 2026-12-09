import { useState, type ReactNode } from "react";
import {
  Activity as AudioLines,
  BookOpen as BookOpenText,
  Box,
  Check,
  PlusCircle as CirclePlus,
  UploadCloud as CloudUpload,
  FolderOpen,
  Home,
  Menu,
  Mic2,
  Settings2,
  X,
} from "lucide-react";
import type { StudioController, StudioPage } from "./useStudio";

const nav: {
  page: StudioPage;
  label: string;
  icon: typeof Home;
  needsProject?: boolean;
}[] = [
  { page: "home", label: "Home", icon: Home },
  { page: "projects", label: "Projects", icon: FolderOpen },
  { page: "new", label: "Create episode", icon: CirclePlus },
  {
    page: "script",
    label: "Script studio",
    icon: BookOpenText,
    needsProject: true,
  },
  { page: "queue", label: "Render queue", icon: AudioLines },
  {
    page: "audio",
    label: "Playback & export",
    icon: CloudUpload,
    needsProject: true,
  },
];

export function StudioShell({
  studio,
  children,
}: {
  studio: StudioController;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const move = (page: StudioPage) => {
    studio.navigate(page, page === "new" ? null : undefined);
    setMenuOpen(false);
  };
  return (
    <div className="studio-shell">
      <a className="skip-link" href="#studio-main">
        Skip to content
      </a>
      <aside
        className={`studio-sidebar ${menuOpen ? "is-open" : ""}`}
        aria-label="Main navigation"
      >
        <button
          className="brand"
          onClick={() => move("home")}
          aria-label="VoxGen home"
        >
          <span className="brand-mark">
            <Mic2 size={24} />
          </span>
          <span>
            <strong>VoxGen</strong>
            <small>Local Podcast Studio</small>
          </span>
        </button>
        <div className="sidebar-rule" />
        <nav className="nav-list">
          {nav.map((item) => (
            <button
              key={item.page}
              className={`nav-item ${studio.page === item.page || (studio.page === "setup" && item.page === "new") ? "active" : ""}`}
              onClick={() => move(item.page)}
              disabled={item.needsProject && !studio.projectId}
            >
              <item.icon size={19} strokeWidth={1.8} />
              <span>{item.label}</span>
              {item.page === "queue" &&
                studio.queueJobs.filter((job) =>
                  ["queued", "running", "retry_wait"].includes(job.status),
                ).length > 0 && (
                  <b className="nav-count">
                    {
                      studio.queueJobs.filter((job) =>
                        ["queued", "running", "retry_wait"].includes(
                          job.status,
                        ),
                      ).length
                    }
                  </b>
                )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-rule" />
          <button
            className={`nav-item ${studio.page === "models" ? "active" : ""}`}
            onClick={() => move("models")}
          >
            <Box size={19} />
            Local models
          </button>
          <button
            className={`nav-item ${studio.page === "settings" ? "active" : ""}`}
            onClick={() => move("settings")}
          >
            <Settings2 size={19} />
            Settings & readiness
          </button>
          <div className="local-foot">
            <span
              className={`status-dot ${studio.ready?.status === "ready" ? "good" : "warn"}`}
            />
            <span>
              {!studio.ready
                ? "Checking local services"
                : studio.ready.status === "ready"
                  ? "Local services ready"
                  : "Check local services"}
            </span>
          </div>
        </div>
      </aside>
      <div className="studio-workspace">
        <header className="studio-topbar">
          <button
            className="mobile-menu icon-button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
          <div className="topbar-context">
            <span className="eyebrow">
              VOXGEN /{" "}
              {studio.page === "new" || studio.page === "setup"
                ? "EPISODE SETUP"
                : studio.page.replace(/_/g, " ").toUpperCase()}
            </span>
            <span className="topbar-project">
              {studio.project?.title || "Your local workspace"}
              {studio.dirty && (
                <b className="unsaved-label"> · Unsaved edits</b>
              )}
            </span>
          </div>
          <div className="topbar-right">
            <button className="mode-pill" onClick={() => move("settings")}>
              <span
                className={`status-dot ${studio.ready?.status === "ready" ? "good" : "warn"}`}
              />
              Local mode
            </button>
            <button
              className="round-avatar"
              onClick={() => move("settings")}
              aria-label="Open settings"
            >
              V
            </button>
          </div>
        </header>
        {studio.error && (
          <div className="global-error" role="alert">
            <span>{studio.error}</span>
            <button
              onClick={() => studio.setError("")}
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}
        <main id="studio-main" className="studio-main">
          {children}
        </main>
        <footer className="studio-footer">
          <span>
            <Check size={14} /> Projects stay on this computer
          </span>
          <span>VoxGen Editorial Studio</span>
        </footer>
      </div>
      {menuOpen && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
