import { useEffect, useState } from "react";
import {
  Cloud,
  Database,
  FileAudio,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { apiRequest } from "../../lib/api";
import "./StoragePage.css";

interface StorageData {
  provider: string;
  connectionStatus: "connected" | "unavailable";
  totalTrackedAssets: number;
  readyAssets: number;
  totalTrackedBytes: number;
  assetsByStatus: {
    status: string;
    count: number;
    totalBytes: number;
  }[];
}

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

export default function StoragePage() {
  const [data, setData] = useState<StorageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadStorage() {
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest<StorageData>(
        "/api/v1/dashboard/storage",
      );
      setData(response.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load storage details.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStorage();
  }, []);

  return (
    <div className="storage-page">
      <div className="storage-toolbar">
        <span>Storage infrastructure</span>
        <button onClick={() => void loadStorage()} disabled={loading}>
          <RefreshCw
            size={15}
            className={loading ? "storage-spinning" : ""}
          />
          Refresh
        </button>
      </div>

      {error && (
        <div className="storage-error">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => void loadStorage()}>Retry</button>
        </div>
      )}

      <section className="storage-provider panel">
        <div className="storage-provider-icon">
          <Cloud size={25} />
        </div>

        <div className="storage-provider-info">
          <span className="storage-eyebrow">OBJECT STORAGE PROVIDER</span>
          <h3>{data?.provider ?? "Backblaze B2"}</h3>
          <p>Audio file storage for the VerseServer catalogue</p>
        </div>

        <div
          className={`storage-connection ${
            data?.connectionStatus === "connected"
              ? "is-connected"
              : data?.connectionStatus === "unavailable"
                ? "is-unavailable"
                : "is-checking"
          }`}
        >
          <span />
          {loading && !data
            ? "Checking connection"
            : data?.connectionStatus === "connected"
              ? "Connected"
              : data?.connectionStatus === "unavailable"
                ? "Unavailable"
                : "Not checked"}
        </div>
      </section>

      <section className="storage-stats-grid">
        <article className="panel storage-stat-card">
          <div className="storage-stat-heading">
            <span>Tracked Audio Assets</span>
            <div className="storage-stat-icon">
              <FileAudio size={19} />
            </div>
          </div>
          <strong>
            {loading && !data
              ? "—"
              : (data?.totalTrackedAssets ?? 0).toLocaleString()}
          </strong>
          <small>Audio asset records in the database</small>
        </article>

        <article className="panel storage-stat-card">
          <div className="storage-stat-heading">
            <span>Ready Assets</span>
            <div className="storage-stat-icon">
              <ShieldCheck size={19} />
            </div>
          </div>
          <strong>
            {loading && !data
              ? "—"
              : (data?.readyAssets ?? 0).toLocaleString()}
          </strong>
          <small>Assets marked as ready for use</small>
        </article>

        <article className="panel storage-stat-card">
          <div className="storage-stat-heading">
            <span>Tracked Storage Usage</span>
            <div className="storage-stat-icon">
              <HardDrive size={19} />
            </div>
          </div>
          <strong>
            {loading && !data
              ? "—"
              : formatBytes(data?.totalTrackedBytes ?? 0)}
          </strong>
          <small>Total file size recorded in the database</small>
        </article>
      </section>

      <section className="panel storage-breakdown">
        <div className="panel-heading">
          <div>
            <h3>Asset Breakdown</h3>
            <p>Tracked audio assets grouped by processing status</p>
          </div>
          <Database size={19} className="muted-icon" />
        </div>

        {loading && !data ? (
          <p className="storage-empty">Loading asset information...</p>
        ) : data?.assetsByStatus.length ? (
          <div className="storage-status-list">
            {data.assetsByStatus.map((item) => (
              <div className="storage-status-row" key={item.status}>
                <div className="storage-status-name">
                  <span className={`storage-status-dot ${item.status.toLowerCase()}`} />
                  <strong>{item.status.replaceAll("_", " ")}</strong>
                </div>

                <span>{item.count.toLocaleString()} assets</span>
                <strong>{formatBytes(item.totalBytes)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="storage-empty">No tracked audio assets found.</p>
        )}
      </section>

      <div className="storage-disclaimer">
        <AlertCircle size={17} />
        <p>
          Usage reflects AudioAsset records tracked by VerseServer. It does
          not represent the entire Backblaze B2 bucket or its total capacity.
        </p>
      </div>
    </div>
  );
}
