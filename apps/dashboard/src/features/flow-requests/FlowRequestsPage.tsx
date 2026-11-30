import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  LoaderCircle,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";

import { apiRequest, ApiError } from "../../lib/api";
import "./FlowRequestsPage.css";

type RequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED";

type ProductionStatus =
  | "QUEUED"
  | "IN_PRODUCTION"
  | "READY_FOR_REVIEW"
  | "PUBLISHED"
  | "FAILED"
  | null;

type FlowRequest = {
  id: string;
  requesterUserId: string | null;
  source?: "USER" | "ADMIN";
  requestedTitle: string;
  requestedArtist: string;
  youtubeUrl: string;
  startSeconds: number | null;
  endSeconds: number | null;
  category: "GLOBAL" | "NEPALI" | "HINDI";
  message: string | null;
  status: RequestStatus;
  productionStatus: ProductionStatus;
  adminNotes: string | null;
  responseMessage: string | null;
  reviewedByAdminId: string | null;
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

type RequestListResponse = {
  data: FlowRequest[];
  pagination: Pagination;
};

const filters: (RequestStatus | "ALL")[] = [
  "ALL",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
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

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`flow-request-status status-${status.toLowerCase()}`}>
      <span />
      {status.replaceAll("_", " ")}
    </span>
  );
}

export default function FlowRequestsPage() {
  const [status, setStatus] = useState<RequestStatus | "ALL">("PENDING");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RequestListResponse | null>(null);
  const [selected, setSelected] = useState<FlowRequest | null>(null);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const [error, setError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [notice, setNotice] = useState("");

  const [adminNotes, setAdminNotes] = useState("");
  const [responseMessage, setResponseMessage] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [createTitle, setCreateTitle] = useState("");
  const [createArtist, setCreateArtist] = useState("");
  const [createYoutubeUrl, setCreateYoutubeUrl] = useState("");
  const [createStart, setCreateStart] = useState("");
  const [createEnd, setCreateEnd] = useState("");
  const [createCategory, setCreateCategory] = useState<"GLOBAL" | "NEPALI" | "HINDI">("GLOBAL");
  const [createMessage, setCreateMessage] = useState("");


  const loadRequests = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });

      if (status !== "ALL") {
        params.set("status", status);
      }

      const response = await apiRequest<FlowRequest[]>(
        `/api/v1/flow-requests?${params.toString()}`,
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
            : "Unable to load Flow requests.",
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

    void loadRequests(controller.signal);

    return () => controller.abort();
  }, [loadRequests]);

  async function openDetails(requestId: string) {
    setSelected(null);
    setDetailLoading(true);
    setReviewError("");
    setAdminNotes("");
    setResponseMessage("");
    setNotice("");

    try {
      const response = await apiRequest<FlowRequest>(
        `/api/v1/flow-requests/${encodeURIComponent(requestId)}`,
      );

      setSelected(response.data);
      setAdminNotes(response.data.adminNotes ?? "");
      setResponseMessage(response.data.responseMessage ?? "");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Flow request details.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function reviewRequest(action: "APPROVED" | "REJECTED") {
    if (!selected || reviewing) return;

    if (action === "REJECTED" && !adminNotes.trim()) {
      setReviewError("Please provide an internal reason before rejecting.");
      return;
    }

    const confirmed = window.confirm(
      action === "APPROVED"
        ? `Approve "${selected.requestedTitle}" and add it to the Production Queue?`
        : `Reject "${selected.requestedTitle}"?`,
    );

    if (!confirmed) return;

    setReviewing(true);
    setReviewError("");

    try {
      const response = await apiRequest<FlowRequest>(
        `/api/v1/flow-requests/${encodeURIComponent(selected.id)}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            ...(adminNotes.trim()
              ? { adminNotes: adminNotes.trim() }
              : {}),
            ...(responseMessage.trim()
              ? { responseMessage: responseMessage.trim() }
              : {}),
          }),
        },
      );

      setSelected(response.data);
      setNotice(
        response.message ||
          (action === "APPROVED"
            ? "Request approved and added to the Production Queue."
            : "Request rejected."),
      );

      await loadRequests();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setReviewError(
          "This request has already been reviewed. Refresh the list to see its latest status.",
        );
      } else {
        setReviewError(
          err instanceof Error
            ? err.message
            : "Unable to review this request.",
        );
      }
    } finally {
      setReviewing(false);
    }
  }


  function parseTimestamp(value: string): number | undefined {
    if (!value.trim()) return undefined;

    const parts = value.trim().split(":");
    if (parts.length > 2 || parts.some((part) => !/^\d+$/.test(part))) {
      throw new Error("Use timestamps in seconds or MM:SS format.");
    }

    if (parts.length === 1) {
      return Number(parts[0]);
    }

    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  async function createAdminRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;

    setCreateError("");

    try {
      const start = parseTimestamp(createStart);
      const end = parseTimestamp(createEnd);

      if ((start === undefined) !== (end === undefined)) {
        throw new Error("Enter both timestamps or leave both blank.");
      }

      if (start !== undefined && end !== undefined && end <= start) {
        throw new Error("End timestamp must be greater than start timestamp.");
      }

      setCreating(true);

      const response = await apiRequest<FlowRequest>(
        "/api/v1/flow-requests/admin-create",
        {
          method: "POST",
          body: JSON.stringify({
            title: createTitle.trim(),
            ...(createArtist.trim() ? { artist: createArtist.trim() } : {}),
            youtubeUrl: createYoutubeUrl.trim(),
            ...(start !== undefined ? { startSeconds: start, endSeconds: end } : {}),
            category: createCategory,
            ...(createMessage.trim() ? { message: createMessage.trim() } : {}),
          }),
        },
      );

      setCreateOpen(false);
      setNotice(response.message || "Admin Flow created and added to Production Queue.");

      setCreateTitle("");
      setCreateArtist("");
      setCreateYoutubeUrl("");
      setCreateStart("");
      setCreateEnd("");
      setCreateCategory("GLOBAL");
      setCreateMessage("");

      setStatus("ALL");
      setPage(1);

      await loadRequests();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Unable to create Flow request.",
      );
    } finally {
      setCreating(false);
    }
  }

  const pagination = result?.pagination;

  return (
    <section className="flow-requests-page">
      <div className="flow-requests-toolbar">
        <div className="flow-requests-filters">
          {filters.map((filter) => (
            <button
              key={filter}
              className={`flow-filter-button ${
                status === filter ? "selected" : ""
              }`}
              onClick={() => {
                setStatus(filter);
                setPage(1);
              }}
            >
              {filter === "ALL" ? "All requests" : filter.replaceAll("_", " ")}
            </button>
          ))}
        </div>

        <div className="flow-requests-toolbar-actions">
          <button
            className="flow-create-button"
            onClick={() => {
              setCreateError("");
              setCreateOpen(true);
            }}
          >
            <Plus size={16} />
            Create Flow
          </button>

          <button
            className="flow-refresh-button"
            onClick={() => void loadRequests()}
            disabled={loading}
          >
          {loading ? (
            <LoaderCircle size={16} className="flow-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="flow-request-notice">
          <Check size={17} />
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notice">
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="flow-request-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => void loadRequests()}>Retry</button>
        </div>
      )}

      <div className="flow-request-summary">
        <div>
          <span className="flow-summary-label">Requests found</span>
          <strong>{pagination?.total ?? "—"}</strong>
        </div>
        <div>
          <span className="flow-summary-label">Current filter</span>
          <strong>{status === "ALL" ? "All" : status.replaceAll("_", " ")}</strong>
        </div>
      </div>

      <div className="flow-request-table-wrap">
        {loading ? (
          <div className="flow-request-state">
            <LoaderCircle size={25} className="flow-spin" />
            <span>Loading Flow requests...</span>
          </div>
        ) : result?.data.length ? (
          <table className="flow-request-table">
            <thead>
              <tr>
                <th>Requested song</th>
                <th>Source</th>
                <th>Category</th>
                <th>Requested at</th>
                <th>Status</th>
                <th>Production</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.data.map((request) => (
                <tr key={request.id}>
                  <td>
                    <div className="flow-request-song-cell">
                      <div className="flow-request-icon">
                        <ClipboardList size={19} />
                      </div>
                      <div>
                        <strong>{request.requestedTitle}</strong>
                        <span>{request.requestedArtist}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`flow-source-badge ${
                        request.source === "ADMIN" ? "admin" : "user"
                      }`}
                    >
                      {request.source === "ADMIN" ? "ADMIN" : "USER"}
                    </span>
                  </td>
                  <td>
                    <span className="flow-category">
                      {request.category.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td className="flow-request-date">
                    {formatDate(request.createdAt)}
                  </td>
                  <td>
                    <StatusBadge status={request.status} />
                  </td>
                  <td>
                    {request.productionStatus ? (
                      <StatusBadge status={request.productionStatus} />
                    ) : (
                      <span className="flow-no-production">—</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="flow-view-button"
                      onClick={() => void openDetails(request.id)}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="flow-request-state">
            <ClipboardList size={28} />
            <strong>No requests found</strong>
            <span>There are no requests matching this filter.</span>
          </div>
        )}
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="flow-request-pagination">
          <span>
            Page {pagination.page} of {pagination.totalPages} ·{" "}
            {pagination.total} requests
          </span>
          <div>
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      )}


      {createOpen && (
        <div className="flow-create-backdrop">
          <section className="flow-create-modal" aria-label="Create Flow request">
            <header className="flow-create-header">
              <div>
                <span className="flow-detail-eyebrow">ADMIN ACTION</span>
                <h3>Create Flow</h3>
              </div>
              <button
                className="flow-detail-close"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                aria-label="Close create form"
              >
                <X size={19} />
              </button>
            </header>

            <form onSubmit={createAdminRequest} className="flow-create-form">
              <p className="flow-create-description">
                Create an admin-originated request. It will be approved and queued
                automatically, but production will not start until separately authorized.
              </p>

              <label>
                Song title
                <input
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  maxLength={160}
                  required
                  placeholder="Enter song title"
                />
              </label>

              <label>
                Artist <span>Optional</span>
                <input
                  value={createArtist}
                  onChange={(e) => setCreateArtist(e.target.value)}
                  maxLength={120}
                  placeholder="Artist name"
                />
              </label>

              <label>
                YouTube URL
                <input
                  type="url"
                  value={createYoutubeUrl}
                  onChange={(e) => setCreateYoutubeUrl(e.target.value)}
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                />
              </label>

              <div className="flow-create-timestamp-grid">
                <label>
                  Start <span>Optional</span>
                  <input
                    value={createStart}
                    onChange={(e) => setCreateStart(e.target.value)}
                    placeholder="0 or 1:20"
                  />
                </label>

                <label>
                  End <span>Optional</span>
                  <input
                    value={createEnd}
                    onChange={(e) => setCreateEnd(e.target.value)}
                    placeholder="0 or 3:45"
                  />
                </label>
              </div>

              <label>
                Category
                <select
                  value={createCategory}
                  onChange={(e) =>
                    setCreateCategory(e.target.value as "GLOBAL" | "NEPALI" | "HINDI")
                  }
                >
                  <option value="GLOBAL">Global</option>
                  <option value="NEPALI">Nepali</option>
                  <option value="HINDI">Hindi</option>
                </select>
              </label>

              <label>
                Message <span>Optional</span>
                <textarea
                  value={createMessage}
                  onChange={(e) => setCreateMessage(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Internal context for this request..."
                />
              </label>

              {createError && (
                <div className="flow-review-error" role="alert">
                  <AlertCircle size={16} />
                  {createError}
                </div>
              )}

              <div className="flow-create-actions">
                <button
                  type="button"
                  className="flow-create-cancel"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="flow-create-submit"
                  disabled={creating}
                >
                  {creating ? (
                    <LoaderCircle size={16} className="flow-spin" />
                  ) : (
                    <Check size={16} />
                  )}
                  Create and queue
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {(detailLoading || selected) && (
        <div className="flow-request-backdrop">
          <section
            className="flow-request-detail-panel"
            aria-label="Flow request details"
          >
            <header className="flow-detail-header">
              <button
                className="flow-detail-back"
                onClick={() => {
                  setSelected(null);
                  setDetailLoading(false);
                }}
                disabled={reviewing}
              >
                <ArrowLeft size={17} />
                Back to requests
              </button>
              <button
                className="flow-detail-close"
                onClick={() => {
                  setSelected(null);
                  setDetailLoading(false);
                }}
                disabled={reviewing}
                aria-label="Close details"
              >
                <X size={19} />
              </button>
            </header>

            {detailLoading ? (
              <div className="flow-request-state flow-detail-loading">
                <LoaderCircle size={25} className="flow-spin" />
                <span>Loading request details...</span>
              </div>
            ) : selected ? (
              <div className="flow-detail-content">
                <div className="flow-detail-title-row">
                  <div className="flow-request-icon large">
                    <ClipboardList size={23} />
                  </div>
                  <div>
                    <span className="flow-detail-eyebrow">FLOW REQUEST</span>
                    <h3>{selected.requestedTitle}</h3>
                    <span>{selected.requestedArtist}</span>
                  </div>
                </div>

                <div className="flow-detail-status-row">
                  <StatusBadge status={selected.status} />
                  <span>Submitted {formatDate(selected.createdAt)}</span>
                </div>

                <div className="flow-detail-section">
                  <h4>Request information</h4>
                  <div className="flow-detail-grid">
                    <div>
                      <span>Category</span>
                      <strong>{selected.category.replaceAll("_", " ")}</strong>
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
                      <span>Start timestamp</span>
                      <strong>{formatTimestamp(selected.startSeconds)}</strong>
                    </div>
                    <div>
                      <span>End timestamp</span>
                      <strong>{formatTimestamp(selected.endSeconds)}</strong>
                    </div>
                  </div>
                </div>

                <div className="flow-detail-section">
                  <h4>YouTube source</h4>
                  <a
                    className="flow-youtube-link"
                    href={selected.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open YouTube video
                    <ExternalLink size={15} />
                  </a>
                </div>

                {selected.message && (
                  <div className="flow-detail-section">
                    <h4>Requester message</h4>
                    <p className="flow-detail-message">{selected.message}</p>
                  </div>
                )}

                {selected.status === "PENDING" ? (
                  <div className="flow-detail-review">
                    <h4>Review request</h4>

                    <label htmlFor="flow-admin-notes">
                      Internal admin notes
                      <span>Visible to admins only</span>
                    </label>
                    <textarea
                      id="flow-admin-notes"
                      value={adminNotes}
                      onChange={(event) => setAdminNotes(event.target.value)}
                      placeholder="Add internal notes or reason for rejection..."
                      rows={3}
                      maxLength={2000}
                    />

                    <label htmlFor="flow-response-message">
                      Response to requester
                      <span>Optional</span>
                    </label>
                    <textarea
                      id="flow-response-message"
                      value={responseMessage}
                      onChange={(event) =>
                        setResponseMessage(event.target.value)
                      }
                      placeholder="Write a message for the requester..."
                      rows={3}
                      maxLength={1000}
                    />

                    {reviewError && (
                      <div className="flow-review-error" role="alert">
                        <AlertCircle size={16} />
                        {reviewError}
                      </div>
                    )}

                    <div className="flow-review-actions">
                      <button
                        className="flow-reject-button"
                        onClick={() => void reviewRequest("REJECTED")}
                        disabled={reviewing}
                      >
                        {reviewing ? (
                          <LoaderCircle size={16} className="flow-spin" />
                        ) : (
                          <X size={16} />
                        )}
                        Reject
                      </button>

                      <button
                        className="flow-approve-button"
                        onClick={() => void reviewRequest("APPROVED")}
                        disabled={reviewing}
                      >
                        {reviewing ? (
                          <LoaderCircle size={16} className="flow-spin" />
                        ) : (
                          <Check size={16} />
                        )}
                        Approve and queue
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flow-detail-section">
                      <h4>Review information</h4>
                      <div className="flow-detail-grid">
                        <div>
                          <span>Reviewed at</span>
                          <strong>
                            {selected.reviewedAt
                              ? formatDate(selected.reviewedAt)
                              : "Not available"}
                          </strong>
                        </div>
                        <div>
                          <span>Reviewed by</span>
                          <strong>
                            {selected.reviewedByAdmin?.name || "Not available"}
                          </strong>
                        </div>
                        <div>
                          <span>Production status</span>
                          <strong>
                            {selected.productionStatus?.replaceAll("_", " ") ||
                              "Not queued"}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {selected.adminNotes && (
                      <div className="flow-detail-section">
                        <h4>Internal admin notes</h4>
                        <p className="flow-detail-message">
                          {selected.adminNotes}
                        </p>
                      </div>
                    )}

                    {selected.responseMessage && (
                      <div className="flow-detail-section">
                        <h4>Response to requester</h4>
                        <p className="flow-detail-message">
                          {selected.responseMessage}
                        </p>
                      </div>
                    )}
                  </>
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
              </div>
            ) : null}
          </section>
        </div>
      )}
    </section>
  );
}
