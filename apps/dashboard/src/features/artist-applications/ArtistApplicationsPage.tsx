
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { ApiError, apiRequest } from "../../lib/api";
import "./ArtistApplicationsPage.css";

type ApplicationStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN";

type ApplicationFilter = "ALL" | ApplicationStatus;

interface ApprovedArtist {
  id: string;
  name: string;
  slug?: string;
}

interface ArtistApplication {
  id: string;
  applicantUserId: string;
  proposedName: string;
  bio: string | null;
  status: ApplicationStatus;
  photoImageKey: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  approvedArtist?: ApprovedArtist | null;
}

interface PhotoPreview {
  applicationId: string;
  imageUrl: string;
  expiresInSeconds: number;
}

const FILTERS: { label: string; value: ApplicationFilter }[] = [
  { label: "All", value: "ALL" },
  { label: "Pending", value: "PENDING" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Withdrawn", value: "WITHDRAWN" },
];

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function ArtistApplicationsPage() {
  const [applications, setApplications] = useState<ArtistApplication[]>([]);
  const [filter, setFilter] = useState<ApplicationFilter>("PENDING");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");

  const [selected, setSelected] = useState<ArtistApplication | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [photoUrl, setPhotoUrl] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);

  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewing, setReviewing] = useState(false);

  const loadApplications = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setListError("");

    try {
      const response = await apiRequest<ArtistApplication[]>(
        "/api/v1/artist-applications",
      );

      setApplications(
        Array.isArray(response.data) ? response.data : [],
      );
    } catch (error) {
      setListError(errorMessage(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const filteredApplications = useMemo(() => {
    if (filter === "ALL") return applications;

    return applications.filter(
      (application) => application.status === filter,
    );
  }, [applications, filter]);

  const counts = useMemo(() => {
    return {
      ALL: applications.length,
      PENDING: applications.filter((item) => item.status === "PENDING").length,
      APPROVED: applications.filter((item) => item.status === "APPROVED").length,
      REJECTED: applications.filter((item) => item.status === "REJECTED").length,
      WITHDRAWN: applications.filter((item) => item.status === "WITHDRAWN").length,
    };
  }, [applications]);

  const openApplication = async (application: ArtistApplication) => {
    setSelected(application);
    setDetailLoading(true);
    setDetailError("");
    setPhotoUrl("");
    setPhotoLoading(false);
    setReviewNotes(application.reviewNotes ?? "");
    setReviewError("");

    try {
      const response = await apiRequest<ArtistApplication>(
        `/api/v1/artist-applications/${encodeURIComponent(application.id)}`,
      );

      const details = response.data;
      setSelected(details);

      if (details.photoImageKey) {
        setPhotoLoading(true);

        try {
          const photoResponse = await apiRequest<PhotoPreview>(
            `/api/v1/artist-applications/${encodeURIComponent(details.id)}/photo`,
          );

          setPhotoUrl(photoResponse.data.imageUrl);
        } catch (error) {
          setDetailError(
            `Could not load the artist photo: ${errorMessage(error)}`,
          );
        } finally {
          setPhotoLoading(false);
        }
      }
    } catch (error) {
      setDetailError(errorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  };

  const closeApplication = () => {
    if (reviewing) return;

    setSelected(null);
    setPhotoUrl("");
    setDetailError("");
    setReviewError("");
  };

  const submitReview = async (action: "APPROVED" | "REJECTED") => {
    if (!selected) return;

    if (action === "APPROVED" && !selected.photoImageKey) {
      setReviewError(
        "A confirmed artist photo is required before approval.",
      );
      return;
    }

    if (action === "REJECTED" && !reviewNotes.trim()) {
      setReviewError("Please provide a reason for rejecting this application.");
      return;
    }

    setReviewing(true);
    setReviewError("");

    try {
      await apiRequest<unknown>(
        `/api/v1/artist-applications/${encodeURIComponent(selected.id)}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            ...(reviewNotes.trim()
              ? { reviewNotes: reviewNotes.trim() }
              : {}),
          }),
        },
      );

      setNotice(
        action === "APPROVED"
          ? "Artist application approved successfully."
          : "Artist application rejected.",
      );

      setSelected(null);
      setPhotoUrl("");
      await loadApplications(true);
    } catch (error) {
      setReviewError(errorMessage(error));
    } finally {
      setReviewing(false);
    }
  };

  return (
    <section className="artist-applications-page">
      <header className="artist-applications-header">
        <div>
          <div className="artist-applications-eyebrow">
            <ShieldCheck size={15} />
            ARTIST MANAGEMENT
          </div>

          <h1>Artist Applications</h1>
          <p>Review applications submitted through VerseHana.</p>
        </div>

        <button
          type="button"
          className="artist-applications-refresh"
          onClick={() => void loadApplications(true)}
          disabled={loading || refreshing}
        >
          {refreshing ? (
            <LoaderCircle className="artist-applications-spin" size={16} />
          ) : (
            <RefreshCw size={16} />
          )}
          Refresh
        </button>
      </header>

      {notice && (
        <div className="artist-applications-notice">
          <Check size={17} />
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notice"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <nav className="artist-applications-filters">
        {FILTERS.map((item) => (
          <button
            type="button"
            key={item.value}
            className={filter === item.value ? "active" : ""}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
            <span>{counts[item.value]}</span>
          </button>
        ))}
      </nav>

      {listError && (
        <div className="artist-applications-error">
          <AlertCircle size={17} />
          <span>{listError}</span>
          <button type="button" onClick={() => void loadApplications(true)}>
            Retry
          </button>
        </div>
      )}

      <div className="artist-applications-table-wrap">
        {loading ? (
          <div className="artist-applications-state">
            <LoaderCircle
              size={25}
              className="artist-applications-spin"
            />
            <span>Loading applications...</span>
          </div>
        ) : filteredApplications.length === 0 ? (
          <div className="artist-applications-state">
            <ShieldCheck size={27} />
            <strong>No applications found</strong>
            <span>No applications match this filter.</span>
          </div>
        ) : (
          <table className="artist-applications-table">
            <thead>
              <tr>
                <th>Artist</th>
                <th>Applicant ID</th>
                <th>Submitted</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>

            <tbody>
              {filteredApplications.map((application) => (
                <tr key={application.id}>
                  <td>
                    <div className="artist-applications-artist">
                      <div className="artist-applications-avatar">
                        {application.proposedName.slice(0, 1).toUpperCase()}
                      </div>

                      <div>
                        <strong>{application.proposedName}</strong>
                        <span>
                          {application.bio || "No bio provided"}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="artist-applications-id">
                    {application.applicantUserId}
                  </td>

                  <td>{formatDate(application.createdAt)}</td>

                  <td>
                    <span
                      className={`artist-application-status status-${application.status.toLowerCase()}`}
                    >
                      {application.status}
                    </span>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="artist-applications-view"
                      onClick={() => void openApplication(application)}
                    >
                      View details
                      <ChevronRight size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <footer className="artist-applications-footer">
        Showing {filteredApplications.length} of {applications.length} applications
      </footer>

      {selected && (
        <div
          className="artist-application-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeApplication();
            }
          }}
        >
          <aside
            className="artist-application-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="artist-application-title"
          >
            <header className="artist-application-panel-header">
              <div>
                <span>APPLICATION REVIEW</span>
                <h2 id="artist-application-title">Artist application</h2>
              </div>

              <button
                type="button"
                className="artist-application-close"
                onClick={closeApplication}
                disabled={reviewing}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </header>

            {detailLoading ? (
              <div className="artist-applications-state">
                <LoaderCircle
                  size={25}
                  className="artist-applications-spin"
                />
                <span>Loading application details...</span>
              </div>
            ) : (
              <div className="artist-application-content">
                {detailError && (
                  <div className="artist-applications-error">
                    <AlertCircle size={17} />
                    <span>{detailError}</span>
                  </div>
                )}

                <div className="artist-application-profile">
                  <div className="artist-application-photo">
                    {photoLoading ? (
                      <LoaderCircle
                        size={24}
                        className="artist-applications-spin"
                      />
                    ) : photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={`${selected.proposedName} profile`}
                      />
                    ) : (
                      <div className="artist-application-no-photo">
                        <strong>
                          {selected.proposedName.slice(0, 1).toUpperCase()}
                        </strong>
                        <span>No confirmed photo</span>
                      </div>
                    )}
                  </div>

                  <div className="artist-application-profile-info">
                    <h3>{selected.proposedName}</h3>
                    <span
                      className={`artist-application-status status-${selected.status.toLowerCase()}`}
                    >
                      {selected.status}
                    </span>
                    <p>Submitted {formatDate(selected.createdAt)}</p>
                  </div>
                </div>

                <section className="artist-application-section">
                  <h4>Applicant information</h4>

                  <div className="artist-application-info">
                    <span>Applicant user ID</span>
                    <strong>{selected.applicantUserId}</strong>
                  </div>

                  <div className="artist-application-info">
                    <span>Application ID</span>
                    <strong>{selected.id}</strong>
                  </div>
                </section>

                <section className="artist-application-section">
                  <h4>Artist bio</h4>
                  <p className="artist-application-bio">
                    {selected.bio || "No bio was provided."}
                  </p>
                </section>

                {selected.approvedArtist && (
                  <section className="artist-application-section">
                    <h4>Created artist</h4>
                    <p className="artist-application-bio">
                      {selected.approvedArtist.name}
                    </p>
                  </section>
                )}

                {selected.reviewNotes && (
                  <section className="artist-application-section">
                    <h4>Review notes</h4>
                    <p className="artist-application-bio">
                      {selected.reviewNotes}
                    </p>
                  </section>
                )}

                {selected.status === "PENDING" && (
                  <section className="artist-application-review">
                    <h4>Review decision</h4>

                    {!selected.photoImageKey && (
                      <div className="artist-application-warning">
                        <AlertCircle size={16} />
                        <span>
                          A confirmed artist photo is required before approval.
                        </span>
                      </div>
                    )}

                    <label htmlFor="artist-application-notes">
                      Review notes
                    </label>

                    <textarea
                      id="artist-application-notes"
                      rows={4}
                      maxLength={2000}
                      value={reviewNotes}
                      onChange={(event) => setReviewNotes(event.target.value)}
                      placeholder="Write feedback or the reason for rejection..."
                      disabled={reviewing}
                    />

                    <p className="artist-application-hint">
                      A note is required when rejecting an application.
                    </p>

                    {reviewError && (
                      <div className="artist-applications-error">
                        <AlertCircle size={16} />
                        <span>{reviewError}</span>
                      </div>
                    )}

                    <div className="artist-application-actions">
                      <button
                        type="button"
                        className="artist-application-reject"
                        onClick={() => void submitReview("REJECTED")}
                        disabled={reviewing}
                      >
                        {reviewing ? (
                          <LoaderCircle
                            size={16}
                            className="artist-applications-spin"
                          />
                        ) : (
                          <X size={16} />
                        )}
                        Reject
                      </button>

                      <button
                        type="button"
                        className="artist-application-approve"
                        onClick={() => void submitReview("APPROVED")}
                        disabled={reviewing || !selected.photoImageKey}
                      >
                        {reviewing ? (
                          <LoaderCircle
                            size={16}
                            className="artist-applications-spin"
                          />
                        ) : (
                          <Check size={16} />
                        )}
                        Approve application
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
