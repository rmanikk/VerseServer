import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  LoaderCircle,
  RefreshCw,
  XCircle,
} from "lucide-react";

import { apiRequest, ApiError } from "../../lib/api";
import "./ReadyForReviewPage.css";

type FlowCategory = "GLOBAL" | "HINDI" | "NEPALI" | "ADMIN_CHOICE";
type ReviewAction = "APPROVE" | "REJECT";

type ReviewFlow = {
  id: string;
  title: string;
  description: string | null;
  category: FlowCategory;
  status: string;
  videoObjectKey: string | null;
  videoContentType: string | null;
  videoFileSizeBytes: string | null;
  videoDurationSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  playbackUrl: string;
};

type ReviewRequest = {
  id: string;
  requestedTitle: string;
  requestedArtist: string | null;
  youtubeUrl: string;
  startSeconds: number | null;
  endSeconds: number | null;
  category: FlowCategory;
  message: string | null;
  status: string;
  productionStatus: string;
  adminNotes: string | null;
  responseMessage: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  flow: ReviewFlow | null;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};


const categories: { value: FlowCategory; label: string }[] = [
  { value: "GLOBAL", label: "Global" },
  { value: "HINDI", label: "Hindi" },
  { value: "NEPALI", label: "Nepali" },
  { value: "ADMIN_CHOICE", label: "Admin Choice" },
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

function formatDuration(seconds: number | null) {
  if (seconds === null || seconds === undefined) return "Not available";

  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function formatFileSize(bytes: string | null) {
  if (!bytes) return "Not available";

  const size = Number(bytes);

  if (!Number.isFinite(size) || size < 0) return "Not available";
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;

  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ReadyForReviewPage() {
  const [category, setCategory] = useState<FlowCategory>("GLOBAL");
  const [page, setPage] = useState(1);
  const [requests, setRequests] = useState<ReviewRequest[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRequests = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        category,
        page: String(page),
        limit: "20",
      });

      const response = await apiRequest<ReviewRequest[]>(
        `/api/v1/flow-requests/ready-for-review?${params.toString()}`,
        { signal },
      );

      const result = response as typeof response & {
        pagination?: Pagination;
      };

      if (!signal?.aborted) {
        setRequests(response.data ?? []);
        setPagination(
          result.pagination ?? {
            page,
            limit: 20,
            total: response.data?.length ?? 0,
            totalPages: 1,
          },
        );
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load content ready for review.",
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [category, page]);

  useEffect(() => {
    const controller = new AbortController();
    void loadRequests(controller.signal);

    return () => controller.abort();
  }, [loadRequests]);

  function changeCategory(nextCategory: FlowCategory) {
    setCategory(nextCategory);
    setPage(1);
    setNotice("");
    setError("");
  }

  async function decide(request: ReviewRequest, action: ReviewAction) {
    if (updatingId) return;

    const confirmed = window.confirm(
      action === "APPROVE"
        ? `Approve "${request.requestedTitle}" and publish it to the ${request.category.replaceAll("_", " ")} catalogue?`
        : `Return "${request.requestedTitle}" to production for correction?`,
    );

    if (!confirmed) return;

    setUpdatingId(request.id);
    setError("");
    setNotice("");

    try {
      const response = await apiRequest<ReviewRequest>(
        `/api/v1/flow-requests/${request.id}/review-decision`,
        {
          method: "PATCH",
          body: JSON.stringify({ action }),
        },
      );

      setNotice(
        response.message ??
          (action === "APPROVE"
            ? "Flow approved and published."
            : "Flow returned to production."),
      );

      await loadRequests();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Unable to process this review decision.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="ready-review-page">
      <div className="ready-review-intro">
        <div className="ready-review-intro-icon">
          <Film size={22} />
        </div>
        <div>
          <h3>Content review workspace</h3>
          <p>
            Preview completed Flow videos and decide whether they should
            enter the published catalogue or return for correction.
          </p>
        </div>
        <button
          className="ready-review-refresh"
          onClick={() => void loadRequests()}
          disabled={loading || Boolean(updatingId)}
          title="Refresh review items"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <div className="ready-review-categories" role="tablist" aria-label="Flow categories">
        {categories.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={category === item.value}
            className={`ready-review-category ${
              category === item.value ? "active" : ""
            }`}
            onClick={() => changeCategory(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="ready-review-notice">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="ready-review-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="ready-review-state">
          <LoaderCircle className="ready-review-spinner" size={25} />
          <span>Loading review items...</span>
        </div>
      ) : requests.length === 0 ? (
        <div className="ready-review-empty">
          <div className="ready-review-empty-icon">
            <Film size={27} />
          </div>
          <h3>No content awaiting review</h3>
          <p>
            There are currently no review-ready MP4 videos in the{" "}
            {categories.find((item) => item.value === category)?.label} category.
          </p>
        </div>
      ) : (
        <div className="ready-review-list">
          {requests.map((request) => (
            <article className="ready-review-card" key={request.id}>
              <div className="ready-review-card-heading">
                <div>
                  <span className="ready-review-category-label">
                    {categories.find((item) => item.value === request.category)?.label ??
                      request.category}
                  </span>
                  <h3>{request.requestedTitle}</h3>
                  <p>
                    {request.requestedArtist || "Artist not specified"}
                  </p>
                </div>

                <span className="ready-review-status">
                  READY FOR REVIEW
                </span>
              </div>

              <div className="ready-review-video">
                {request.flow?.playbackUrl ? (
                  <video
                    controls
                    preload="metadata"
                    playsInline
                    src={request.flow.playbackUrl}
                  >
                    Your browser does not support video playback.
                  </video>
                ) : (
                  <div className="ready-review-video-unavailable">
                    <AlertCircle size={22} />
                    <span>Video preview is unavailable. Refresh the page.</span>
                  </div>
                )}
              </div>

              <div className="ready-review-metadata">
                <div>
                  <span>Request received</span>
                  <strong>{formatDate(request.createdAt)}</strong>
                </div>
                <div>
                  <span>Video duration</span>
                  <strong>
                    {formatDuration(request.flow?.videoDurationSeconds ?? null)}
                  </strong>
                </div>
                <div>
                  <span>File size</span>
                  <strong>
                    {formatFileSize(request.flow?.videoFileSizeBytes ?? null)}
                  </strong>
                </div>
              </div>

              {request.message && (
                <div className="ready-review-detail">
                  <span>Requester message</span>
                  <p>{request.message}</p>
                </div>
              )}

              {request.flow?.description && (
                <div className="ready-review-detail">
                  <span>Video description</span>
                  <p>{request.flow.description}</p>
                </div>
              )}

              <div className="ready-review-source">
                <span>Original source</span>
                <a
                  href={request.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open source video <ExternalLink size={14} />
                </a>
              </div>

              <div className="ready-review-card-footer">
                <div className="ready-review-original-category">
                  Category inherited from request:{" "}
                  <strong>{request.category.replaceAll("_", " ")}</strong>
                </div>

                <div className="ready-review-actions">
                  <button
                    type="button"
                    className="ready-review-reject"
                    disabled={Boolean(updatingId) || !request.flow?.playbackUrl}
                    onClick={() => void decide(request, "REJECT")}
                  >
                    {updatingId === request.id ? (
                      <LoaderCircle className="ready-review-spinner" size={16} />
                    ) : (
                      <XCircle size={16} />
                    )}
                    Reject
                  </button>

                  <button
                    type="button"
                    className="ready-review-approve"
                    disabled={Boolean(updatingId) || !request.flow?.playbackUrl}
                    onClick={() => void decide(request, "APPROVE")}
                  >
                    {updatingId === request.id ? (
                      <LoaderCircle className="ready-review-spinner" size={16} />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                    Approve & Publish
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="ready-review-pagination">
          <span>
            Page {pagination.page} of {pagination.totalPages}
            {" · "}
            {pagination.total} review items
          </span>
          <div>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() =>
                setPage((current) =>
                  Math.min(pagination.totalPages, current + 1),
                )
              }
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
