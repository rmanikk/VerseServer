import { useEffect, useState } from "react";
import {
  Disc3,
  Users,
  FileAudio,
  UserCheck,
  Clock3,
  ShieldCheck,
  Activity,
  RefreshCw,
} from "lucide-react";

import { apiRequest } from "../../lib/api";
import "./OverviewPage.css";

interface OverviewData {
  stats: {
    totalSongs: number;
    publishedSongs: number;
    activeArtists: number;
    pendingSongSubmissions: number;
    pendingArtistApplications: number;
  };
  recentActivity: {
    id: string;
    type: "artist_application" | "song_submission";
    title: string;
    description: string;
    status: string;
    createdAt: string;
  }[];
}

function formatTime(value: string) {
  const date = new Date(value);

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOverview() {
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest<OverviewData>(
        "/api/v1/dashboard/overview",
      );
      setData(response.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load overview.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  const stats = data
    ? [
        {
          label: "Total Songs",
          value: data.stats.totalSongs,
          detail: `${data.stats.publishedSongs} approved in catalogue`,
          icon: Disc3,
        },
        {
          label: "Active Artists",
          value: data.stats.activeArtists,
          detail: "Currently active artist accounts",
          icon: Users,
        },
        {
          label: "Pending Submissions",
          value: data.stats.pendingSongSubmissions,
          detail: "Waiting for song review",
          icon: FileAudio,
        },
        {
          label: "Pending Applications",
          value: data.stats.pendingArtistApplications,
          detail: "Waiting for artist review",
          icon: UserCheck,
        },
      ]
    : [];

  return (
    <div className="overview-page">
      <div className="overview-toolbar">
        <span>Live database statistics</span>
        <button onClick={() => void loadOverview()} disabled={loading}>
          <RefreshCw size={15} className={loading ? "overview-spinning" : ""} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="overview-error">
          <span>{error}</span>
          <button onClick={() => void loadOverview()}>Try again</button>
        </div>
      )}

      <section className="stats-grid">
        {loading && !data
          ? Array.from({ length: 4 }).map((_, index) => (
              <article className="stat-card overview-loading-card" key={index}>
                <span className="overview-skeleton" />
                <span className="overview-skeleton overview-skeleton-value" />
                <span className="overview-skeleton overview-skeleton-detail" />
              </article>
            ))
          : stats.map((stat) => {
              const Icon = stat.icon;

              return (
                <article className="stat-card" key={stat.label}>
                  <div className="stat-top">
                    <span>{stat.label}</span>
                    <div className="stat-icon">
                      <Icon size={19} />
                    </div>
                  </div>
                  <div className="stat-value">{stat.value.toLocaleString()}</div>
                  <div className="stat-footer">
                    <span>{stat.detail}</span>
                  </div>
                </article>
              );
            })}
      </section>

      <section className="overview-grid">
        <article className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent Activity</h3>
              <p>Latest artist applications and song submissions</p>
            </div>
            <Activity size={19} className="muted-icon" />
          </div>

          <div className="activity-list">
            {loading && !data ? (
              <p className="overview-empty">Loading activity...</p>
            ) : data?.recentActivity.length ? (
              data.recentActivity.map((item) => (
                <div className="activity-item" key={item.id}>
                  <div
                    className={`activity-icon ${
                      item.type === "song_submission" ? "submission" : "artist"
                    }`}
                  >
                    {item.type === "song_submission" ? (
                      <FileAudio size={17} />
                    ) : (
                      <Users size={17} />
                    )}
                  </div>

                  <div className="activity-description">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                    <small>{item.status.replaceAll("_", " ")}</small>
                  </div>

                  <time>{formatTime(item.createdAt)}</time>
                </div>
              ))
            ) : (
              <p className="overview-empty">No recent activity found.</p>
            )}
          </div>
        </article>

        <article className="panel pending-panel">
          <div className="panel-heading">
            <div>
              <h3>Needs Attention</h3>
              <p>Items waiting for admin action</p>
            </div>
            <Clock3 size={19} className="muted-icon" />
          </div>

          <div className="pending-item">
            <div className="pending-icon submission">
              <FileAudio size={18} />
            </div>
            <div>
              <strong>Song submissions</strong>
              <span>Waiting for review</span>
            </div>
            <b>{data?.stats.pendingSongSubmissions ?? "—"}</b>
          </div>

          <div className="pending-item">
            <div className="pending-icon artist">
              <Users size={18} />
            </div>
            <div>
              <strong>Artist applications</strong>
              <span>Waiting for approval</span>
            </div>
            <b>{data?.stats.pendingArtistApplications ?? "—"}</b>
          </div>

          <div className="pending-note">
            <ShieldCheck size={16} />
            Review pending items to keep the catalogue up to date.
          </div>
        </article>
      </section>
    </div>
  );
}
