import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  ListChecks,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";

import { apiRequest, ApiError } from "../../lib/api";
import "./ProductionQueuePage.css";

type ProductionStatus =
  | "QUEUED"
  | "IN_PRODUCTION"
  | "READY_FOR_REVIEW"
  | "FAILED";

type QueueStatus = "ALL" | "QUEUED" | "IN_PRODUCTION" | "FAILED";

type FlowRequest = {
  id: string;
  requesterUserId: string | null;
  source?: "USER" | "ADMIN";
  requestedTitle: string;
  requestedArtist: string;
  youtubeUrl: string | null;
  song?: {
    id: string;
    title: string;
    durationSeconds: number | null;
    artists: { artist: { name: string } }[];
  } | null;
  startSeconds: number | null;
  endSeconds: number | null;
  category: "GLOBAL" | "NEPALI" | "HINDI";
  message: string | null;
  status: "APPROVED";
  productionStatus: ProductionStatus;
  adminNotes: string | null;
  responseMessage: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedByAdmin?: {
    id: string;
    name: string;
    email: string;
  } | null;
  flow?: {
    id: string;
    title: string;
    status: string;
  } | null;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type QueueCounts = {
  QUEUED: number;
  IN_PRODUCTION: number;
  FAILED: number;
};

type QueueResponse = {
  data: FlowRequest[];
  counts: QueueCounts;
  pagination: Pagination;
};

const filters: QueueStatus[] = [
  "ALL",
  "QUEUED",
  "IN_PRODUCTION",
  "FAILED",
];

function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTimestamp(seconds: number | null) {
  if (seconds === null || seconds === undefined) return "Not specified";

  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function formatStatus(status: string) {
  return status.replaceAll("_", " ");
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`flow-request-status status-${status.toLowerCase()}`}>
      <span />
      {formatStatus(status)}
    </span>
  );
}

export default function ProductionQueuePage({ flowCreated }: { flowCreated: boolean }) {
  const showNewest = useRef(flowCreated);
  const [revision, setRevision] = useState(0);
  function refreshQueue() {
    setRevision((value) => value + 1);
  }

  const [status, setStatus] = useState<QueueStatus>("ALL");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<QueueResponse | null>(null);
  const [selected, setSelected] = useState<FlowRequest | null>(null);

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState(
    flowCreated ? "Flow created successfully and added to the Production Queue." : "",
  );

  const loadQueue = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });

      if (status !== "ALL") {
        params.set("productionStatus", status);
      }

      const response = await apiRequest<FlowRequest[]>(
        `/api/v1/flow-requests/production-queue?${params.toString()}`,
        { signal },
      );

      if (!signal?.aborted) {
        const paginated = response as typeof response & {
          pagination?: Pagination;
          counts?: Partial<QueueCounts>;
        };

        // The queue is oldest first. Also recover when the last row on a page is removed.
        const lastPage = Math.max(1, paginated.pagination?.totalPages ?? 1);
        const target = showNewest.current ? lastPage : Math.min(page, lastPage);
        showNewest.current = false;
        if (target !== page) {
          setPage(target);
          return;
        }

        setResult({
          data: response.data,
          counts: {
            QUEUED: paginated.counts?.QUEUED ?? 0,
            IN_PRODUCTION: paginated.counts?.IN_PRODUCTION ?? 0,
            FAILED: paginated.counts?.FAILED ?? 0,
          },
          pagination: paginated.pagination ?? {
            page,
            limit: 20,
            total: response.data.length,
            totalPages: 1,
          },
        });
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load the Production Queue.",
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, status]);

  useEffect(() => {
    const controller = new AbortController();
    void loadQueue(controller.signal);

    return () => controller.abort();
  }, [loadQueue, revision]);

  function changeFilter(nextStatus: QueueStatus) {
    showNewest.current = false;
    setStatus(nextStatus);
    setPage(1);
    setSelected(null);
    setNotice("");
    setActionError("");
    setError("");
  }

  async function updateStatus(
    nextStatus: ProductionStatus,
    request: FlowRequest | null = selected,
  ) {
    if (!request || updating) return;

    const isAuthorization =
      nextStatus === "IN_PRODUCTION" &&
      request.productionStatus === "QUEUED";

    const allowedTransitions: Record<ProductionStatus, ProductionStatus[]> = {
      QUEUED: ["IN_PRODUCTION"],
      IN_PRODUCTION: ["FAILED"],
      READY_FOR_REVIEW: [],
      FAILED: ["QUEUED"],
    };

    if (!allowedTransitions[request.productionStatus].includes(nextStatus)) {
      const message = "This status transition is not allowed.";

      if (selected?.id === request.id) {
        setActionError(message);
      } else {
        setError(message);
      }

      return;
    }

    const confirmed = window.confirm(
      isAuthorization
        ? `Accept "${request.requestedTitle}" and authorize production?`
        : `Change "${request.requestedTitle}" to ${formatStatus(nextStatus)}?`,
    );

    if (!confirmed) return;

    setUpdating(true);
    setActionError("");
    setError("");
    setNotice("");

    try {
      const response = await apiRequest<FlowRequest>(
        `/api/v1/flow-requests/${encodeURIComponent(request.id)}/production-status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            productionStatus: nextStatus,
          }),
        },
      );

      setSelected((current) =>
        current?.id === request.id ? response.data : current,
      );

      setNotice(
        isAuthorization
          ? `"${request.requestedTitle}" accepted and authorized for production.`
          : `Production status updated to ${formatStatus(nextStatus)}.`,
      );

      refreshQueue();
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 409
          ? "This request may have changed elsewhere. Refresh the queue and try again."
          : err instanceof Error
            ? err.message
            : "Unable to update production status.";

      if (selected?.id === request.id) {
        setActionError(message);
      } else {
        setError(message);
      }
    } finally {
      setUpdating(false);
    }
  }


  async function removeFromQueue(request: FlowRequest) {
    const failed = request.productionStatus === "FAILED";
    if (updating || (!failed && request.productionStatus !== "QUEUED")) return;

    const confirmed = window.confirm(
      failed
        ? `Remove "${request.requestedTitle}" from the Production Queue? Its production history will be retained.`
        : `Reject "${request.requestedTitle}"? It will be removed from the production queue.`,
    );

    if (!confirmed) return;

    setUpdating(true);
    setActionError("");
    setError("");
    setNotice("");

    try {
      const action = failed ? "remove-from-queue" : "reject";
      const response = await apiRequest(
        `/api/v1/flow-requests/${encodeURIComponent(request.id)}/${action}`,
        { method: "PATCH" },
      );

      if (!response?.success) throw new Error(response?.message || "Unable to remove this request.");

      setSelected((current) => current?.id === request.id ? null : current);
      setNotice(failed
        ? "Flow removed from the Production Queue successfully."
        : `"${request.requestedTitle}" was rejected and removed from the queue.`);

      refreshQueue();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to remove this request.";

      if (selected?.id === request.id) {
        setActionError(message);
      } else {
        setError(message);
      }
    } finally {
      setUpdating(false);
    }
  }

  function queueRemovalButton(request: FlowRequest) {
    const failed = request.productionStatus === "FAILED";
    if (!failed && request.productionStatus !== "QUEUED") return null;

    return (
      <button
        className="flow-queue-row-danger"
        disabled={updating}
        onClick={() => void removeFromQueue(request)}
        title={failed ? "Remove from Production Queue" : "Reject queued request"}
        aria-label={failed
          ? `Remove ${request.requestedTitle} from Production Queue`
          : `Reject ${request.requestedTitle}`}
      >
        {failed ? <Trash2 size={17} /> : <X size={17} />}
      </button>
    );
  }

  const requests = result?.data ?? [];
  const pagination = result?.pagination;

  const counts: QueueCounts = result?.counts ?? {
    QUEUED: 0,
    IN_PRODUCTION: 0,
    FAILED: 0,
  };

  return (
    <section className="flow-queue-page">
      <div className="flow-queue-toolbar">
        <div className="flow-queue-filters">
          {filters.map((filter) => (
            <button
              key={filter}
              className={`flow-filter-button ${
                status === filter ? "selected" : ""
              }`}
              onClick={() => changeFilter(filter)}
            >
              {filter === "ALL" ? "All statuses" : formatStatus(filter)}
            </button>
          ))}
        </div>

        <button
          className="flow-refresh-button"
          onClick={refreshQueue}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? "flow-queue-spin" : ""} />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="flow-request-notice" role="status">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notice">
            <X size={15} />
          </button>
        </div>
      )}

      {error && (
        <div className="flow-request-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={refreshQueue}>Retry</button>
        </div>
      )}

      <div className="flow-queue-summary">
        <div>
          <span className="flow-summary-label">Queued</span>
          <strong>{counts.QUEUED}</strong>
        </div>

        <div>
          <span className="flow-summary-label">In Production</span>
          <strong>{counts.IN_PRODUCTION}</strong>
        </div>

        <div>
          <span className="flow-summary-label">Failed</span>
          <strong>{counts.FAILED}</strong>
        </div>
      </div>

      <div className="flow-request-table-wrap">
        <table className="flow-request-table flow-queue-table">
          <thead>
            <tr>
              <th>Requested Song</th>
              <th>Source</th>
              <th>Category</th>
              <th>Production Status</th>
              <th>Approved At</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {loading && !result ? (
              <tr>
                <td colSpan={6}>
                  <div className="flow-request-state">
                    <LoaderCircle size={25} className="flow-queue-spin" />
                    Loading Production Queue...
                  </div>
                </td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="flow-request-state">
                    <ListChecks size={30} />
                    <strong>No production requests found</strong>
                    <span>
                      Approved Flow Requests will appear here.
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              requests.map((request) => (
                <tr key={request.id}>
                  <td>
                    <div className="flow-request-song-cell">
                      <div className="flow-request-icon">
                        <ListChecks size={19} />
                      </div>

                      <div>
                        <strong>{request.requestedTitle}</strong>
                        <span>{request.requestedArtist}</span>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span
                      className={`flow-queue-source ${
                        request.source === "ADMIN" ? "admin" : "user"
                      }`}
                    >
                      {request.source === "ADMIN" ? "ADMIN" : "USER"}
                    </span>
                  </td>

                  <td>
                    <span className="flow-category">
                      {request.category}
                    </span>
                  </td>

                  <td>
                    <StatusBadge status={request.productionStatus} />
                  </td>

                  <td className="flow-request-date">
                    {request.reviewedAt
                      ? formatDate(request.reviewedAt)
                      : "Not available"}
                  </td>

                  <td>
                    <div className="flow-queue-row-actions">
                      <button
                        className="flow-view-button"
                        onClick={() => {
                          setSelected(request);
                          setActionError("");
                          setNotice("");
                        }}
                      >
                        View details
                      </button>

                      {request.productionStatus === "QUEUED" && (
                        <button
                          className="flow-queue-row-accept"
                          disabled={updating}
                          onClick={() => {
                            void updateStatus("IN_PRODUCTION", request);
                          }}
                          title="Authorize production"
                          aria-label={`Authorize production for ${request.requestedTitle}`}
                        >
                          {updating ? (
                            <LoaderCircle
                              size={14}
                              className="flow-queue-spin"
                            />
                          ) : (
                            <CheckCircle2 size={17} />
                          )}
                        </button>
                      )}

                      {queueRemovalButton(request)}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flow-request-pagination">
        <span>
          {pagination
            ? `${pagination.total} production requests`
            : "Production requests"}
        </span>

        <div>
          <button
            aria-label="Previous page"
            disabled={!pagination || page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <ChevronLeft size={17} />
          </button>

          <span>
            Page {pagination?.page ?? page} of {Math.max(1, pagination?.totalPages ?? 1)}
          </span>

          <button
            aria-label="Next page"
            disabled={
              !pagination ||
              page >= pagination.totalPages ||
              loading
            }
            onClick={() => setPage((current) => current + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      {selected && (
        <div
          className="flow-request-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !updating) {
              setSelected(null);
            }
          }}
        >
          <section
            className="flow-request-detail-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Production request details"
          >
            <header className="flow-detail-header">
              <button
                className="flow-detail-back"
                onClick={() => setSelected(null)}
                disabled={updating}
              >
                <ArrowLeft size={17} />
                Back to queue
              </button>

              <button
                className="flow-detail-close"
                aria-label="Close details"
                onClick={() => setSelected(null)}
                disabled={updating}
              >
                <X size={19} />
              </button>
            </header>

            <div className="flow-detail-content">
              <div className="flow-detail-title-row">
                <div className="flow-request-icon large">
                  <ListChecks size={24} />
                </div>

                <div>
                  <span className="flow-detail-eyebrow">
                    PRODUCTION REQUEST
                  </span>

                  <h3>{selected.requestedTitle}</h3>
                  <span>{selected.requestedArtist}</span>
                </div>
              </div>

              <div className="flow-detail-status-row">
                <StatusBadge status={selected.productionStatus} />
                <span>Requested {formatDate(selected.createdAt)}</span>
              </div>

              <div className="flow-detail-section">
                <h4>Request information</h4>

                <div className="flow-detail-grid">
                  <div>
                    <span>Category</span>
                    <strong>{selected.category}</strong>
                  </div>

                  <div>
                    <span>Request source</span>
                    <strong>
                      {selected.source === "ADMIN"
                        ? "Admin-created"
                        : selected.requesterUserId || "Unavailable"}
                    </strong>
                  </div>

                  <div>
                    <span>Requested start</span>
                    <strong>{formatTimestamp(selected.startSeconds)}</strong>
                  </div>

                  <div>
                    <span>Requested end</span>
                    <strong>{formatTimestamp(selected.endSeconds)}</strong>
                  </div>

                  <div>
                    <span>Approved by</span>
                    <strong>
                      {selected.reviewedByAdmin?.name ?? "Not available"}
                    </strong>
                  </div>

                  <div>
                    <span>Approved at</span>
                    <strong>
                      {selected.reviewedAt
                        ? formatDate(selected.reviewedAt)
                        : "Not available"}
                    </strong>
                  </div>
                </div>
              </div>

              {selected.song && (
                <div className="flow-detail-section">
                  <h4>Catalogue song</h4>
                  <div className="flow-detail-grid">
                    <div>
                      <span>Song title</span>
                      <strong>{selected.song.title}</strong>
                    </div>
                    <div>
                      <span>Artist</span>
                      <strong>
                        {selected.song.artists
                          .map((credit) => credit.artist.name)
                          .join(", ") || selected.requestedArtist}
                      </strong>
                    </div>
                    <div>
                      <span>Duration</span>
                      <strong>
                        {formatTimestamp(selected.song.durationSeconds)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {selected.youtubeUrl && (
                <div className="flow-detail-section">
                  <h4>Source video</h4>
                  <a
                    className="flow-youtube-link"
                    href={selected.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={15} />
                    Open YouTube link
                  </a>
                </div>
              )}

              {selected.message && (
                <div className="flow-detail-section">
                  <h4>Requester message</h4>
                  <p className="flow-detail-message">{selected.message}</p>
                </div>
              )}

              {selected.adminNotes && (
                <div className="flow-detail-section">
                  <h4>Internal admin notes</h4>
                  <p className="flow-detail-message">{selected.adminNotes}</p>
                </div>
              )}

              {selected.flow && (
                <div className="flow-detail-section">
                  <h4>Linked Flow</h4>

                  <div className="flow-linked-content">
                    <strong>{selected.flow.title}</strong>
                    <StatusBadge status={selected.flow.status} />
                  </div>
                </div>
              )}

              <div className="flow-queue-actions">
                <h4>Production workflow</h4>

                <p>
                  Authorize queued requests for production. Requests in
                  production will move to review when the VerseHana production
                  pipeline sends its completed output. These actions do not
                  publish the Flow.
                </p>

                {actionError && (
                  <div className="flow-review-error" role="alert">
                    <AlertCircle size={16} />
                    {actionError}
                  </div>
                )}

                <div className="flow-queue-action-buttons">
                  {selected.productionStatus === "QUEUED" && (
                    <button
                      className="flow-queue-next-button"
                      disabled={updating}
                      onClick={() => {
                        void updateStatus("IN_PRODUCTION", selected);
                      }}
                    >
                      {updating ? (
                        <LoaderCircle
                          size={16}
                          className="flow-queue-spin"
                        />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}

                      Authorize Production
                    </button>
                  )}

                  {queueRemovalButton(selected)}

                  {selected.productionStatus === "IN_PRODUCTION" && (
                    <button
                      className="flow-queue-fail-button"
                      disabled={updating}
                      onClick={() => {
                        void updateStatus("FAILED", selected);
                      }}
                    >
                      {updating ? (
                        <LoaderCircle
                          size={16}
                          className="flow-queue-spin"
                        />
                      ) : (
                        <X size={16} />
                      )}

                      Mark Production Failed
                    </button>
                  )}

                  {selected.productionStatus === "FAILED" && (
                    <button
                      className="flow-queue-next-button"
                      disabled={updating}
                      onClick={() => {
                        void updateStatus("QUEUED", selected);
                      }}
                    >
                      {updating ? (
                        <LoaderCircle
                          size={16}
                          className="flow-queue-spin"
                        />
                      ) : (
                        <RefreshCw size={16} />
                      )}

                      Return to Queue
                    </button>
                  )}

                  {selected.productionStatus === "READY_FOR_REVIEW" && (
                    <p>
                      This request belongs in the separate Ready for Review
                      workflow, not the Production Queue.
                    </p>
                  )}
                </div>

                {updating && (
                  <span className="flow-queue-updating">
                    Updating production status...
                  </span>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}