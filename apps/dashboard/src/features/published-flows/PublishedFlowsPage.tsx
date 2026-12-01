import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Check,
  Edit3,
  Film,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, apiRequest } from "../../lib/api";
import "./PublishedFlowsPage.css";

type FlowCategory = "GLOBAL" | "HINDI" | "NEPALI" | "ADMIN_CHOICE";
type FlowStatus = "PUBLISHED" | "ARCHIVED";

type Flow = {
  id: string;
  title: string;
  description: string | null;
  category: FlowCategory;
  status: FlowStatus;
  videoContentType: string | null;
  videoFileSizeBytes: string | null;
  videoDurationSeconds: number | null;
  playbackUrl: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  flowRequest?: {
    id: string;
    requestedTitle: string;
    requestedArtist: string | null;
    youtubeUrl: string;
    category: FlowCategory;
    source: string;
    createdAt: string;
  } | null;
};

type UploadUrlResponse = {
  uploadUrl: string;
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
  expiresInSeconds: number;
};

const categories: { value: FlowCategory; label: string }[] = [
  { value: "GLOBAL", label: "Global" },
  { value: "HINDI", label: "Hindi" },
  { value: "NEPALI", label: "Nepali" },
  { value: "ADMIN_CHOICE", label: "Admin Choice" },
];

function formatDate(value: string | null) {
  if (!value) return "Not available";
  return new Date(value).toLocaleString();
}

function formatSize(value: string | null) {
  if (!value) return "Unknown size";
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return "Unknown size";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PublishedFlowsPage() {
  const [category, setCategory] = useState<FlowCategory>("GLOBAL");
  const [status, setStatus] = useState<FlowStatus>("PUBLISHED");
  const [flows, setFlows] = useState<Flow[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingFlow, setEditingFlow] = useState<Flow | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);

  const loadFlows = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        category,
        status,
        page: "1",
        limit: "100",
      });

      const response = await apiRequest<Flow[]>(
        `/api/v1/flows?${query.toString()}`,
      );

      setFlows(response.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Unable to load Published Flows.",
      );
    } finally {
      setLoading(false);
    }
  }, [category, status]);

  useEffect(() => {
    void loadFlows();
  }, [loadFlows]);

  function openCreateForm() {
    setEditingFlow(null);
    setTitle("");
    setDescription("");
    setVideoFile(null);
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEditForm(flow: Flow) {
    setEditingFlow(flow);
    setTitle(flow.title);
    setDescription(flow.description ?? "");
    setVideoFile(null);
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function closeForm() {
    if (working) return;
    setFormOpen(false);
    setEditingFlow(null);
    setVideoFile(null);
  }

  async function saveFlow(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");

    try {
      if (editingFlow) {
        await apiRequest<Flow>(`/api/v1/flows/${editingFlow.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim() || null,
          }),
        });

        setNotice("Flow details updated.");
      } else {
        if (category !== "ADMIN_CHOICE") {
          throw new Error("Manual creation is only available for Admin Choice.");
        }

        if (!videoFile) {
          throw new Error("Select an MP4 video before publishing.");
        }

        if (
          videoFile.type !== "video/mp4" ||
          !videoFile.name.toLowerCase().endsWith(".mp4")
        ) {
          throw new Error("Please select a valid MP4 file.");
        }

        if (videoFile.size > 100 * 1024 * 1024) {
          throw new Error("The MP4 file must not exceed 100 MB.");
        }

        const uploadResponse = await apiRequest<UploadUrlResponse>(
          "/api/v1/flows/admin-choice/upload-url",
          {
            method: "POST",
            body: JSON.stringify({
              contentType: "video/mp4",
              fileSizeBytes: videoFile.size,
            }),
          },
        );

        const uploadResult = await fetch(uploadResponse.data.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "video/mp4",
          },
          body: videoFile,
        });

        if (!uploadResult.ok) {
          throw new Error(
            `MP4 upload failed with status ${uploadResult.status}.`,
          );
        }

        await apiRequest<Flow>("/api/v1/flows/admin-choice", {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim() || null,
            objectKey: uploadResponse.data.objectKey,
            contentType: "video/mp4",
            fileSizeBytes: videoFile.size,
          }),
        });

        setNotice("Admin Choice Flow published successfully.");
      }

      setFormOpen(false);
      setEditingFlow(null);
      setVideoFile(null);
      await loadFlows();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Unable to save Flow.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function changeArchiveStatus(flow: Flow) {
    const restoring = flow.status === "ARCHIVED";
    const confirmed = window.confirm(
      restoring
        ? `Restore "${flow.title}" to Published Flows?`
        : `Archive "${flow.title}"?`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError("");
    setNotice("");

    try {
      await apiRequest<Flow>(
        `/api/v1/flows/${flow.id}/${restoring ? "restore" : "archive"}`,
        { method: "PATCH" },
      );

      setNotice(restoring ? "Flow restored." : "Flow archived.");
      await loadFlows();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update Flow status.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function deleteFlow(flow: Flow) {
    if (
      flow.category !== "ADMIN_CHOICE" ||
      flow.flowRequest
    ) {
      setError("Only manually created Admin Choice Flows can be deleted.");
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete "${flow.title}" and its stored video? This cannot be undone.`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError("");
    setNotice("");

    try {
      await apiRequest<{ id: string }>(`/api/v1/flows/${flow.id}`, {
        method: "DELETE",
      });

      setNotice("Admin Choice Flow deleted.");
      await loadFlows();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete Flow.",
      );
    } finally {
      setWorking(false);
    }
  }

  const isAdminChoice = category === "ADMIN_CHOICE";

  return (
    <section className="published-flows">
      <div className="published-toolbar">
        <div>
          <p className="published-kicker">CONTENT CATALOGUE</p>
          <h3>Published Flows</h3>
          <p className="published-description">
            Manage published VerseFlow videos by their original category.
          </p>
        </div>

        <div className="published-toolbar-actions">
          <button
            className="published-secondary-button"
            onClick={() => void loadFlows()}
            disabled={loading || working}
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          {isAdminChoice && status === "PUBLISHED" && (
            <button
              className="published-primary-button"
              onClick={openCreateForm}
              disabled={working}
            >
              <Plus size={17} />
              Create Admin Choice
            </button>
          )}
        </div>
      </div>

      <div className="published-category-tabs">
        {categories.map((item) => (
          <button
            key={item.value}
            className={category === item.value ? "active" : ""}
            onClick={() => setCategory(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="published-status-tabs">
        <button
          className={status === "PUBLISHED" ? "active" : ""}
          onClick={() => setStatus("PUBLISHED")}
        >
          Published
        </button>
        <button
          className={status === "ARCHIVED" ? "active" : ""}
          onClick={() => setStatus("ARCHIVED")}
        >
          Archived
        </button>
        <span>{flows.length} items</span>
      </div>

      {notice && <div className="published-notice">{notice}</div>}
      {error && <div className="published-error">{error}</div>}

      {loading ? (
        <div className="published-empty">
          <Loader2 className="published-spinner" size={25} />
          <span>Loading catalogue...</span>
        </div>
      ) : flows.length === 0 ? (
        <div className="published-empty">
          <Film size={30} />
          <strong>No {status.toLowerCase()} Flows in this category</strong>
          <span>
            {isAdminChoice && status === "PUBLISHED"
              ? "Create an Admin Choice Flow and upload its MP4 video."
              : "Content will appear here when it reaches this catalogue category."}
          </span>
        </div>
      ) : (
        <div className="published-grid">
          {flows.map((flow) => (
            <article className="published-card" key={flow.id}>
              <div className="published-video">
                {flow.playbackUrl ? (
                  <video
                    controls
                    preload="metadata"
                    src={flow.playbackUrl}
                  />
                ) : (
                  <div className="published-video-unavailable">
                    <Film size={28} />
                    <span>Video unavailable</span>
                  </div>
                )}
              </div>

              <div className="published-card-body">
                <div className="published-card-topline">
                  <span className="published-category-label">
                    {categories.find((item) => item.value === flow.category)?.label}
                  </span>
                  <span className={`published-state ${flow.status.toLowerCase()}`}>
                    {flow.status}
                  </span>
                </div>

                <h4>{flow.title}</h4>
                {flow.description && <p>{flow.description}</p>}

                {flow.flowRequest && (
                  <div className="published-source">
                    <span>Original request</span>
                    <strong>{flow.flowRequest.requestedTitle}</strong>
                    {flow.flowRequest.requestedArtist && (
                      <small>{flow.flowRequest.requestedArtist}</small>
                    )}
                  </div>
                )}

                <div className="published-metadata">
                  <span>Video size: {formatSize(flow.videoFileSizeBytes)}</span>
                  <span>
                    {flow.videoDurationSeconds
                      ? `Duration: ${flow.videoDurationSeconds}s`
                      : "Duration: Not recorded"}
                  </span>
                  <span>
                    {flow.status === "ARCHIVED" ? "Archived" : "Published"}:{" "}
                    {formatDate(
                      flow.status === "ARCHIVED"
                        ? flow.archivedAt
                        : flow.publishedAt,
                    )}
                  </span>
                </div>

                <div className="published-card-actions">
                  <button
                    onClick={() => openEditForm(flow)}
                    disabled={working}
                  >
                    <Edit3 size={15} />
                    Edit details
                  </button>

                  <button
                    onClick={() => void changeArchiveStatus(flow)}
                    disabled={working}
                  >
                    {flow.status === "ARCHIVED" ? (
                      <RotateCcw size={15} />
                    ) : (
                      <Archive size={15} />
                    )}
                    {flow.status === "ARCHIVED" ? "Restore" : "Archive"}
                  </button>

                  {flow.category === "ADMIN_CHOICE" && !flow.flowRequest && (
                    <button
                      className="published-delete-button"
                      onClick={() => void deleteFlow(flow)}
                      disabled={working}
                    >
                      <Trash2 size={15} />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {formOpen && (
        <div className="published-modal-backdrop">
          <form className="published-modal" onSubmit={saveFlow}>
            <div className="published-modal-heading">
              <div>
                <span>{editingFlow ? "EDIT CATALOGUE ITEM" : "NEW ADMIN CHOICE"}</span>
                <h3>{editingFlow ? "Edit Flow details" : "Create Admin Choice"}</h3>
              </div>
              <button
                type="button"
                className="published-modal-close"
                onClick={closeForm}
                disabled={working}
                aria-label="Close form"
              >
                <X size={19} />
              </button>
            </div>

            <label>
              Title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={160}
                required
                placeholder="Enter Flow title"
              />
            </label>

            <label>
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={5000}
                rows={4}
                placeholder="Add a description (optional)"
              />
            </label>

            {!editingFlow && (
              <label>
                MP4 video (required, maximum 100 MB)
                <input
                  type="file"
                  accept="video/mp4,.mp4"
                  required
                  onChange={(event) =>
                    setVideoFile(event.target.files?.[0] ?? null)
                  }
                />
                {videoFile && (
                  <small className="published-file-info">
                    {videoFile.name} · {formatSize(String(videoFile.size))}
                  </small>
                )}
              </label>
            )}

            {editingFlow && (
              <p className="published-edit-note">
                The original video and category are protected. This form only
                updates the title and description.
              </p>
            )}

            {error && <div className="published-error">{error}</div>}

            <div className="published-modal-actions">
              <button
                type="button"
                className="published-secondary-button"
                onClick={closeForm}
                disabled={working}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="published-primary-button"
                disabled={working || !title.trim() || (!editingFlow && !videoFile)}
              >
                {working ? (
                  <Loader2 className="published-spinner" size={16} />
                ) : (
                  <Check size={16} />
                )}
                {working
                  ? "Saving..."
                  : editingFlow
                    ? "Save changes"
                    : "Upload and publish"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
