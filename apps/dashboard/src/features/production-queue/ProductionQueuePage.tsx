import { useCallback, useEffect, useState } from "react";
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
  X,
} from "lucide-react";

import { apiRequest, ApiError } from "../../lib/api";
import "./ProductionQueuePage.css";

type ProductionStatus =
  | "QUEUED"
  | "IN_PRODUCTION"
  | "READY_FOR_REVIEW"
  | "FAILED";

type FlowRequest = {
  id: string;
  requesterUserId: string;
  requestedTitle: string;
  requestedArtist: string;
  youtubeUrl: string;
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

type QueueResponse = {
  data: FlowRequest[];
  pagination: Pagination;
};

type FilterStatus = ProductionStatus | "ALL";

const filters: FilterStatus[] = [
  "ALL",
  "QUEUED",
  "IN_PRODUCTION",
  "READY_FOR_REVIEW",
  "FAILED",
];

const transitions: Record<ProductionStatus, ProductionStatus[]> = {
  QUEUED: ["IN_PRODUCTION"],
  IN_PRODUCTION: ["READY_FOR_REVIEW", "FAILED"],
  READY_FOR_REVIEW: ["IN_PRODUCTION", "FAILED"],
  FAILED: ["QUEUED"],
};

const transitionLabels: Record<ProductionStatus, string> = {
  QUEUED: "Move to In Production",
  IN_PRODUCTION: "Mark Ready for Review",
  READY_FOR_REVIEW: "Return to In Production",
  FAILED: "Return to Queue",
};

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

export default function ProductionQueuePage() {
  const [status, setStatus] = useState<FilterStatus>("ALL");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<QueueResponse | null>(null);
  const [selected, setSelected] = useState<FlowRequest | null>(null);

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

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
        };

        setResult({
          data: response.data,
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
  }, [loadQueue]);

  function changeFilter(nextStatus: FilterStatus) {
    setStatus(nextStatus);
    setPage(1);
    setSelected(null);
    setNotice("");
    setActionError("");
  }

  async function updateStatus(nextStatus: ProductionStatus) {
    if (!selected || updating) return;

    const allowed = transitions[selected.productionStatus];

    if (!allowed.includes(nextStatus)) {
      setActionError("This status transition is not allowed.");
      return;
    }

    const confirmed = window.confirm(
      `Change "${selected.requestedTitle}" to ${formatStatus(nextStatus)}?`,
    );

    if (!confirmed) return;

    setUpdating(true);
    setActionError("");
    setNotice("");

    try {
      const response = await apiRequest<FlowRequest>(
        `/api/v1/flow-requests/${encodeURIComponent(selected.id)}/production-status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            productionStatus: nextStatus,
          }),
        },
      );

      setSelected(response.data);
      setNotice(
        `Production status updated to ${formatStatus(nextStatus)}.`,
      );

      await loadQueue();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setActionError(
          "This request may have changed elsewhere. Refresh the queue and try again.",
        );
      } else {
        setActionError(
          err instanceof Error
            ? err.message
            : "Unable to update production status.",
        );
      }
    } finally {
      setUpdating(false);
    }
  }

  const requests = result?.data ?? [];
  const pagination = result?.pagination;

  const counts = {
    QUEUED: requests.filter((item) => item.productionStatus === "QUEUED").length,
    IN_PRODUCTION: requests.filter(
      (item) => item.productionStatus === "IN_PRODUCTION",
    ).length,
    READY_FOR_REVIEW: requests.filter(
      (item) => item.productionStatus === "READY_FOR_REVIEW",
    ).length,
    FAILED: requests.filter((item) => item.productionStatus === "FAILED").length,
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
          onClick={() => void loadQueue()}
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
          <button onClick={() => void loadQueue()}>Retry</button>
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
          <span className="flow-summary-label">Ready for Review</span>
          <strong>{counts.READY_FOR_REVIEW}</strong>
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
              <th>Category</th>
              <th>Production Status</th>
              <th>Approved At</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {loading && !result ? (
              <tr>
                <td colSpan={5}>
                  <div className="flow-request-state">
                    <LoaderCircle size={25} className="flow-queue-spin" />
                    Loading Production Queue...
                  </div>
                </td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={5}>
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
            Page {pagination?.page ?? page} of {pagination?.totalPages ?? 1}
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
                    <span>Requester ID</span>
                    <strong>{selected.requesterUserId}</strong>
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
                  Update the production stage as work progresses. These
                  actions do not publish the Flow.
                </p>

                {actionError && (
                  <div className="flow-review-error" role="alert">
                    <AlertCircle size={16} />
                    {actionError}
                  </div>
                )}

                <div className="flow-queue-action-buttons">
                  {transitions[selected.productionStatus].map((nextStatus) => (
                    <button
                      key={nextStatus}
                      className={
                        nextStatus === "FAILED"
                          ? "flow-queue-fail-button"
                          : "flow-queue-next-button"
                      }
                      disabled={updating}
                      onClick={() => void updateStatus(nextStatus)}
                    >
                      {updating ? (
                        <LoaderCircle
                          size={16}
                          className="flow-queue-spin"
                        />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      {transitionLabels[nextStatus]}
                    </button>
                  ))}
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
