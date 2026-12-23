import { useEffect, useState } from "react";
import {
  Activity,
  ClipboardList,
  ChevronDown,
  Disc3,
  FileAudio,
  Film,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  LogOut,
  Menu,
  Music2,
  Settings,
  Users,
  X,
} from "lucide-react";

import { useAuth } from "./auth/AuthContext";
import LoginPage from "./auth/LoginPage";
import SongSubmissionsPage from "./features/song-submissions/SongSubmissionsPage";
import FlowRequestsPage from "./features/flow-requests/FlowRequestsPage";
import ProductionQueuePage from "./features/production-queue/ProductionQueuePage";
import ReadyForReviewPage from "./features/flow-reviews/ReadyForReviewPage";
import PublishedFlowsPage from "./features/published-flows/PublishedFlowsPage";
import ArtistApplicationsPage from "./features/artist-applications/ArtistApplicationsPage";
import ArtistsPage from "./features/artists/ArtistsPage";
import SongsPage from "./features/songs/SongsPage";
import OverviewPage from "./features/overview/OverviewPage";
import StoragePage from "./features/overview/StoragePage";
import SettingsPage from "./features/overview/SettingsPage";
import "./App.css";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Song Submissions", icon: FileAudio },
  { label: "Flow Requests", icon: ClipboardList },
  { label: "Production Queue", icon: ListChecks },
  { label: "Ready for Review", icon: Film },
  { label: "Published Flows", icon: Film },
  { label: "Artist Applications", icon: Users },
  { label: "Artists", icon: Music2 },
  { label: "Songs", icon: Disc3 },
];

const pages = [...navigation.map(({ label }) => label), "Storage", "Settings"];

function pageHash(page: string) {
  return "#" + page.toLowerCase().replaceAll(" ", "-");
}

function currentPage() {
  return pages.find((page) => pageHash(page) === window.location.hash.split("?")[0]) ?? "Overview";
}

function App() {
  const { admin, loading, logout } = useAuth();

  const [activePage, setActivePage] = useState(currentPage);
  const [flowCreated, setFlowCreated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    function syncPage() {
      const page = currentPage();
      setActivePage(page);
      setSidebarOpen(false);
      if (page !== "Production Queue") setFlowCreated(false);
    }

    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);


  if (loading) {
    return (
      <div className="auth-loading" role="status">
        <div className="brand">
          <div className="brand-mark"><Music2 size={22} strokeWidth={2.5} /></div>
          <div><h1>VerseServer</h1><span>ADMIN CONSOLE</span></div>
        </div>
        <LoaderCircle size={30} aria-label="Loading dashboard" />
      </div>
    );
  }

  if (!admin) {
    return <LoginPage />;
  }

  const adminInitial = admin.name.charAt(0).toUpperCase();

  const pageDescriptions: Record<string, string> = {
    Overview: "Here's what's happening across VerseServer.",
    "Song Submissions": "Review and manage incoming music submissions.",
    "Flow Requests": "Review user requests for new VerseFlow content.",
    "Production Queue": "Manage approved requests moving through VerseFlow production.",
    "Ready for Review": "Preview and approve completed VerseFlow videos before publication.",
    "Published Flows": "Manage published VerseFlow content across all categories.",
    "Artist Applications": "Review artist applications from VerseHana.",
    Artists: "Manage registered artists and their catalogue.",
    Songs: "Manage the published music catalogue.",
    Storage: "Monitor audio assets and Backblaze B2 connectivity.",
    Settings: "Manage your administrator profile and security.",
  };

  const selectPage = (page: string) => {
    window.location.assign(pageHash(page));
    setSidebarOpen(false);
  };

  return (
    <div className="dashboard-shell">
      {sidebarOpen && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Music2 size={22} strokeWidth={2.5} />
          </div>

          <div>
            <h1>VerseServer</h1>
            <span>ADMIN CONSOLE</span>
          </div>

          <button
            className="mobile-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.label;

            return (
              <button
                key={item.label}
                className={`nav-item ${active ? "active" : ""}`}
                onClick={() => selectPage(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-label">SYSTEM</div>

          <button
            className={`nav-item ${activePage === "Storage" ? "active" : ""}`}
            onClick={() => selectPage("Storage")}
          >
            <Activity size={19} />
            <span>Storage</span>
          </button>

          <button
            className={`nav-item ${activePage === "Settings" ? "active" : ""}`}
            onClick={() => selectPage("Settings")}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>

          <div className="sidebar-status">
            <div className="status-indicator" />
            <div>
              <strong>Admin session active</strong>
              <span>Authenticated with API</span>
            </div>
          </div>

          <div className="sidebar-footer">
            <div className="admin-avatar">{adminInitial}</div>

            <div className="admin-info">
              <strong>{admin.name}</strong>
              <span>{admin.email}</span>
            </div>

            <ChevronDown size={16} className="footer-chevron" />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={21} />
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-separator">/</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-divider" />

            <div className="topbar-profile">
              <div className="admin-avatar">{adminInitial}</div>

              <div>
                <strong>{admin.name}</strong>
                <span>{admin.email}</span>
              </div>
            </div>

            <button
              className="icon-button"
              aria-label="Log out"
              title="Log out"
              onClick={logout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                VERSESERVER / MANAGEMENT
              </div>

              <h2>{activePage}</h2>

              <p>
                {pageDescriptions[activePage] ??
                  `Manage ${activePage.toLowerCase()} across VerseServer.`}
              </p>
            </div>
          </div>

          {activePage === "Overview" ? (
            <OverviewPage />
          ) : activePage === "Song Submissions" ? (
            <SongSubmissionsPage />
          ) : activePage === "Flow Requests" ? (
            <FlowRequestsPage
              onCreated={() => {
                setFlowCreated(true);
                selectPage("Production Queue");
              }}
            />
          ) : activePage === "Production Queue" ? (
            <ProductionQueuePage flowCreated={flowCreated} />
          ) : activePage === "Ready for Review" ? (
            <ReadyForReviewPage />
          ) : activePage === "Published Flows" ? (
            <PublishedFlowsPage />
          ) : activePage === "Artist Applications" ? (
            <ArtistApplicationsPage />
          ) : activePage === "Artists" ? (
            <ArtistsPage />
          ) : activePage === "Songs" ? (
            <SongsPage />
          ) : activePage === "Storage" ? (
            <StoragePage />
          ) : activePage === "Settings" ? (
            <SettingsPage />
          ) : null}

          <footer className="page-footer">
            <span>VerseServer Admin Console</span>
            <span>Infrastructure for VerseHana</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
