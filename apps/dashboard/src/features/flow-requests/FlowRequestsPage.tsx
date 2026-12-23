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
  | "WAITING_FOR_SONG"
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

type AvailableFlowSong = {
  id: string;
  title: string;
  durationSeconds: number | null;
  artists: { artist: { name: string } }[];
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

export default function FlowRequestsPage({ onCreated }: { onCreated: () => void }) {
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



  const [songCreateOpen, setSongCreateOpen] = useState(false);
  const [availableSongs, setAvailableSongs] = useState<AvailableFlowSong[]>([]);
  const [songSearch, setSongSearch] = useState("");
  const [selectedSongId, setSelectedSongId] = useState("");
  const [songCategory, setSongCategory] =
    useState<"GLOBAL" | "NEPALI" | "HINDI">("GLOBAL");
  const [loadingSongs, setLoadingSongs] = useState(false);
  const [creatingSongRequest, setCreatingSongRequest] = useState(false);
  const [songCreateError, setSongCreateError] = useState("");
  const [songPickerMode, setSongPickerMode] = useState<"CREATE" | "ATTACH">("CREATE");
  const [songCreateStep, setSongCreateStep] = useState<"SELECT" | "REVIEW">("SELECT");
  const [attachRequestId, setAttachRequestId] = useState("");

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


  async function loadAvailableSongs(search = songSearch) {
    setLoadingSongs(true);
    setSongCreateError("");

    try {
      const query = search.trim()
        ? `?search=${encodeURIComponent(search.trim())}`
        : "";

      const response = await apiRequest<AvailableFlowSong[]>(
        `/api/v1/flow-requests/available-songs${query}`,
      );

      setAvailableSongs(response.data);
      setSelectedSongId((current) =>
        response.data.some((song) => song.id === current)
          ? current
          : response.data[0]?.id ?? "",
      );
    } catch (err) {
      setSongCreateError(
        err instanceof Error ? err.message : "Unable to load available songs.",
      );
    } finally {
      setLoadingSongs(false);
    }
  }

  async function createRequestFromSong(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (creatingSongRequest || !selectedSongId) return;

    setCreatingSongRequest(true);
    setSongCreateError("");

    try {
      const attaching = songPickerMode === "ATTACH";
      const endpoint = attaching
        ? `/api/v1/flow-requests/${encodeURIComponent(attachRequestId)}/attach-song`
        : "/api/v1/flow-requests/admin-create-from-song";

      const response = await apiRequest<FlowRequest>(endpoint, {
        method: attaching ? "PATCH" : "POST",
        body: JSON.stringify(
          attaching
            ? { songId: selectedSongId }
            : { songId: selectedSongId, category: songCategory },
        ),
      });

      if (!response?.success || !response.data?.id) {
        throw new Error(response?.message || "Unable to complete the catalogue song action.");
      }

      setSongCreateOpen(false);
      if (!attaching) {
        setSelected(null);
        onCreated();
        return;
      }

      setNotice(
        response.message || "Catalogue song linked. The request is now queued for production.",
      );
      setSelected(response.data);
      setSongSearch("");
      setAvailableSongs([]);
      setSelectedSongId("");
      setAttachRequestId("");
      setSongPickerMode("CREATE");
      setSongCreateStep("SELECT");
      setSongCategory("GLOBAL");
      setStatus("ALL");
      setPage(1);
      await loadRequests();
    } catch (err) {
      setSongCreateError(
        err instanceof Error
          ? err.message
          : "Unable to complete the catalogue song action.",
      );
    } finally {
      setCreatingSongRequest(false);
    }
  }

  const selectedAvailableSong = availableSongs.find(
    (song) => song.id === selectedSongId,
  );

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
              setSongPickerMode("CREATE");
              setSongCreateStep("SELECT");
              setAttachRequestId("");
              setSongCreateError("");
              setSongSearch("");
              setSelectedSongId("");
              setSongCreateOpen(true);
              void loadAvailableSongs("");
            }}
          >
            <Plus size={16} />
            New Flow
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


      {songCreateOpen && (
        <div className="flow-create-backdrop">
          <section
            className="flow-create-modal"
            aria-label="Add catalogue song to Flow queue"
          >
            <header className="flow-create-header">
              <div>
                <span className="flow-detail-eyebrow">CATALOGUE SONG</span>
                <h3>{songPickerMode === "ATTACH" ? "Attach Song" : "Create Flow"}</h3>
              </div>

              <button
                className="flow-detail-close"
                onClick={() => setSongCreateOpen(false)}
                disabled={creatingSongRequest}
                aria-label="Close song picker"
              >
                <X size={19} />
              </button>
            </header>

            <form
              onSubmit={(event) => {
                if (
                  songPickerMode === "CREATE" &&
                  songCreateStep === "SELECT"
                ) {
                  event.preventDefault();
                  if (selectedSongId) {
                    setSongCreateError("");
                    setSongCreateStep("REVIEW");
                  }
                  return;
                }

                void createRequestFromSong(event);
              }}
              className="flow-create-form"
            >
              {songPickerMode === "CREATE" && (
                <div className="flow-create-steps">
                  <span className={songCreateStep === "SELECT" ? "active" : "complete"}>
                    <b>1</b> Choose song
                  </span>
                  <span className={songCreateStep === "REVIEW" ? "active" : ""}>
                    <b>2</b> Review and create
                  </span>
                </div>
              )}

              {songPickerMode === "ATTACH" || songCreateStep === "SELECT" ? (
                <>
                  <p className="flow-create-description">
                    {songPickerMode === "ATTACH"
                      ? "Choose an approved catalogue song with a ready default audio file. It will be linked to this request without changing the catalogue song."
                      : "Find an approved song in your catalogue. Select a song to continue and review its Flow category before production starts."}
                  </p>

                  <div className="flow-song-search">
                    <input
                      aria-label="Search catalogue songs"
                      value={songSearch}
                      onChange={(event) => setSongSearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void loadAvailableSongs();
                        }
                      }}
                      maxLength={160}
                      placeholder="Search by song title or artist..."
                    />
                    <button
                      type="button"
                      className="flow-song-search-button"
                      onClick={() => void loadAvailableSongs()}
                      disabled={loadingSongs}
                    >
                      {loadingSongs ? (
                        <LoaderCircle size={16} className="flow-spin" />
                      ) : (
                        <RefreshCw size={16} />
                      )}
                      Search
                    </button>
                  </div>

                  <div className="flow-song-results-heading">
                    <span>Available songs</span>
                    <span>
                      {loadingSongs ? "Loading..." : `${availableSongs.length} found`}
                    </span>
                  </div>

                  <div className="flow-song-results" role="listbox" aria-label="Available catalogue songs">
                    {availableSongs.map((song) => {
                      const artists = song.artists
                        .map((credit) => credit.artist.name)
                        .join(", ");

                      const selected = selectedSongId === song.id;

                      return (
                        <button
                          key={song.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`flow-song-option${selected ? " selected" : ""}`}
                          onClick={() => setSelectedSongId(song.id)}
                          disabled={loadingSongs}
                        >
                          <span className="flow-song-artwork">
                            <ClipboardList size={19} />
                          </span>
                          <span className="flow-song-option-info">
                            <strong>{song.title}</strong>
                            <span>{artists || "Unknown artist"}</span>
                            <small>{formatTimestamp(song.durationSeconds)}</small>
                          </span>
                          <span className="flow-song-selection">
                            {selected ? <Check size={18} /> : null}
                          </span>
                        </button>
                      );
                    })}

                    {!loadingSongs && availableSongs.length === 0 && (
                      <div className="flow-song-empty">
                        <ClipboardList size={25} />
                        <strong>No eligible songs found</strong>
                        <span>
                          Try another search. Songs must be approved and have a
                          ready default audio file.
                        </span>
                      </div>
                    )}
                  </div>

                  {songCreateError && (
                    <div className="flow-review-error" role="alert">
                      <AlertCircle size={16} />
                      {songCreateError}
                    </div>
                  )}

                  <div className="flow-create-actions">
                    <button
                      type="button"
                      className="flow-create-cancel"
                      onClick={() => setSongCreateOpen(false)}
                      disabled={creatingSongRequest}
                    >
                      Cancel
                    </button>

                    <button
                      type={songPickerMode === "ATTACH" ? "submit" : "submit"}
                      className="flow-create-submit"
                      disabled={
                        creatingSongRequest ||
                        loadingSongs ||
                        !selectedSongId
                      }
                    >
                      {songPickerMode === "ATTACH" ? (
                        <>
                          <Check size={16} />
                          Attach Song and Queue
                        </>
                      ) : (
                        <>
                          Continue
                          <ChevronRight size={16} />
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="flow-create-description">
                    Confirm the catalogue song and choose which Flow category
                    it belongs to. Production will be queued after you start.
                  </p>

                  {selectedAvailableSong && (
                    <div className="flow-song-review-card">
                      <span className="flow-song-artwork">
                        <ClipboardList size={21} />
                      </span>
                      <div>
                        <strong>{selectedAvailableSong.title}</strong>
                        <span>
                          {selectedAvailableSong.artists
                            .map((credit) => credit.artist.name)
                            .join(", ") || "Unknown artist"}
                        </span>
                        <small>
                          {formatTimestamp(selectedAvailableSong.durationSeconds)}
                        </small>
                      </div>
                    </div>
                  )}

                  <label>
                    Flow category
                    <select
                      value={songCategory}
                      onChange={(event) =>
                        setSongCategory(
                          event.target.value as "GLOBAL" | "NEPALI" | "HINDI",
                        )
                      }
                    >
                      <option value="GLOBAL">Global</option>
                      <option value="NEPALI">Nepali</option>
                      <option value="HINDI">Hindi</option>
                    </select>
                  </label>

                  <div className="flow-create-confirmation">
                    <Check size={17} />
                    <span>
                      This will create a new admin Flow request and add it to
                      the Production Queue.
                    </span>
                  </div>

                  {songCreateError && (
                    <div className="flow-review-error" role="alert">
                      <AlertCircle size={16} />
                      {songCreateError}
                    </div>
                  )}

                  <div className="flow-create-actions">
                    <button
                      type="button"
                      className="flow-create-cancel"
                      onClick={() => {
                        setSongCreateError("");
                        setSongCreateStep("SELECT");
                      }}
                      disabled={creatingSongRequest}
                    >
                      <ArrowLeft size={15} />
                      Back
                    </button>

                    <button
                      type="submit"
                      className="flow-create-submit"
                      disabled={creatingSongRequest || !selectedSongId}
                    >
                      {creatingSongRequest ? (
                        <LoaderCircle size={16} className="flow-spin" />
                      ) : (
                        <Check size={16} />
                      )}
                      Start Production
                    </button>
                  </div>
                </>
              )}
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

                {selected.source === "USER" &&
                  selected.status === "APPROVED" &&
                  selected.productionStatus === "WAITING_FOR_SONG" &&
                  !selected.song && (
                    <div className="flow-detail-section">
                      <h4>Song required</h4>
                      <p className="flow-detail-message">
                        This request is approved and waiting for an approved
                        catalogue song with a ready default audio file.
                      </p>
                      <button
                        className="flow-create-submit"
                        onClick={() => {
                          setSongPickerMode("ATTACH");
                          setAttachRequestId(selected.id);
                          setSongCreateError("");
                          setSongSearch("");
                          setSelectedSongId("");
                          setSongCreateOpen(true);
                          void loadAvailableSongs("");
                        }}
                      >
                        <Check size={16} />
                        Attach Song
                      </button>
                    </div>
                  )}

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
                )}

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
                        Approve and wait for song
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
