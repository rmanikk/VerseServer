import { useEffect, useState } from "react";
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
import { ApiError, apiRequest, type ApiResponse } from "../../lib/api";
import { VideoPages, VideoSkeleton, VideoStudio, VideoThumbnail } from "../flow-reviews/VideoStudio";
import { Moderation, Overview } from "./Engagement";
import { sourceTitle, artist, dateTime, useVideoLocation, type Video } from "../flow-reviews/video";
import "./PublishedFlowsPage.css";

type Flow = Video & {
  publishedAt: string | null;
  _count: { views: number; likes: number; comments: number };
  uniqueViewers: number;
  recent?: { kind: string; at: string }[];
};

type UploadUrlResponse = {
  uploadUrl: string;
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
  expiresInSeconds: number;
};

function formatSize(value: string | null) {
  if (!value) return "Unknown size";
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return "Unknown size";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PublishedFlowsPage() {
  const { page, params, selected, navigate, close } = useVideoLocation();
  const category = params.get("category") || "";
  const status = params.get("status") === "ARCHIVED" ? "ARCHIVED" : "PUBLISHED";
  const search = params.get("search") || "";
  const sort = params.get("sort") || "newest";
  const comments = params.get("comments");
  const [categories, setCategories] = useState<string[]>([]);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 });
  const [revision, refresh] = useState(0);
  const [flows, setFlows] = useState<Flow[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const key = JSON.stringify([page, category, status, search, sort, revision]);
  const loading = key !== loadedKey;
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingFlow, setEditingFlow] = useState<Flow | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = new URLSearchParams({
      ...(category && { category }),
      status, search, sort,
      page: String(page),
      limit: "15",
    });
    const timer = setTimeout(() => apiRequest<Flow[]>(`/api/v1/flows?${query}`, { signal })
      .then(result => {
        if (signal.aborted) return;
        const response = result as ApiResponse<Flow[]> & {
          categories: string[];
          pagination: { total: number; totalPages: number };
        };
        if (!response?.success || !Array.isArray(response.data) || !response.pagination ||
            !Array.isArray(response.categories)) {
          throw new Error("Catalogue data is incomplete. Refresh after the API is updated.");
        }
        setError("");
        setFlows(response.data);
        setCategories(response.categories);
        setPagination(response.pagination);
      })
      .catch(err => {
        if (signal.aborted) return;
        setFlows([]);
        setPagination({ total: 0, totalPages: 0 });
        setError(err instanceof Error ? err.message : "Unable to load Published Flows.");
      })
      .finally(() => {
        if (!signal.aborted) setLoadedKey(key);
      }), search ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [category, status, page, key, search, sort]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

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
    if (selected) navigate({ video: null }, true);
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
      refresh(n => n + 1);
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
        : `Hide "${flow.title}" from VerseHana? Engagement will be retained.`,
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

      navigate({ video: null, page: flows.length === 1 && page > 1 && flows[0].id === flow.id ? page - 1 : page }, true);
      setNotice(restoring ? "Flow restored." : "Flow hidden.");
      refresh(n => n + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update Flow status.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function deleteFlow(flow: Flow) {
    const confirmed = window.confirm(
      `Permanently delete "${flow.title}" and all its engagement? Shared and production media will be retained. This cannot be undone.`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError("");
    setNotice("");

    try {
      const { data } = await apiRequest<{ id: string; cleanup: string }>(`/api/v1/flows/${flow.id}`, {
        method: "DELETE",
      });

      navigate({ video: null, page: flows.length === 1 && page > 1 && flows[0].id === flow.id ? page - 1 : page }, true);
      setNotice(data.cleanup === "queued" ? "Flow deleted. Video cleanup queued." : "Flow permanently deleted.");
      refresh(n => n + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete Flow.",
      );
    } finally {
      setWorking(false);
    }
  }

  const current = flows.find(flow => flow.id === selected);
  const isAdminChoice = category === "ADMIN_CHOICE";

  const open = (video: string) => navigate({ video });
  const filter = (id: string) => navigate({ comments: id || "all", video: null });
  return (
    <section className="published-flows">
      <div className="published-toolbar">
        <div>
          <p className="published-kicker">CONTENT CATALOGUE</p>
          <h3>Published Flows</h3>
          <p className="published-description">
            Manage visibility, audience activity and public video details.
          </p>
        </div>

        <div className="published-toolbar-actions">
          <button
            className="published-secondary-button"
            onClick={() => refresh(n => n + 1)}
            disabled={loading || working}
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          {!comments && isAdminChoice && status === "PUBLISHED" && (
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

      <Overview revision={revision} open={open} />
      <div className="published-status-tabs">
        <button className={!comments ? "active" : ""} onClick={() => navigate({ comments: null })}>Catalogue</button>
        <button className={comments ? "active" : ""} onClick={() => filter("")}>Comments</button>
      </div>
      {notice && <div className="published-notice" role="status">{notice}</div>}
      {error && <div className="published-error" role="alert">{error}</div>}
      {comments ? <Moderation key={comments} revision={revision} open={open}
        flowId={comments === "all" ? "" : comments} filter={filter}
        changed={() => { setNotice("Comment deleted."); refresh(n => n + 1); }} /> : <>
      <div className="published-category-tabs">
        {["", ...categories].map((item) => (
          <button
            key={item}
            className={category === item ? "active" : ""}
            onClick={() => navigate({ category: item, page: 1 })}
          >
            {item.replaceAll("_", " ") || "ALL"}
          </button>
        ))}
      </div>

      <div className="published-status-tabs">
        <button
          className={status === "PUBLISHED" ? "active" : ""}
          onClick={() => navigate({ status: null, page: 1 })}
        >
          Visible
        </button>
        <button
          className={status === "ARCHIVED" ? "active" : ""}
          onClick={() => navigate({ status: "ARCHIVED", page: 1 })}
        >
          Hidden
        </button>
        <input type="search" aria-label="Search Flows" placeholder="Title, song or artist" maxLength={160}
          value={search} onChange={e => navigate({ search: e.target.value, page: 1 }, true)} />
        <select value={sort} aria-label="Sort Flows" onChange={e => navigate({ sort: e.target.value, page: 1 })}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
          <option value="views">Most views</option><option value="likes">Most likes</option>
          <option value="comments">Most comments</option>
        </select>
        <span>{pagination.total} {pagination.total === 1 ? "item" : "items"}</span>
      </div>



      {loading ? (
        <VideoSkeleton />
      ) : error && !flows.length ? null : flows.length === 0 ? (
        <div className="published-empty">
          <Film size={30} />
          <strong>No matching {status === "ARCHIVED" ? "hidden" : "visible"} Flows</strong>
          <span>
            {isAdminChoice && status === "PUBLISHED"
              ? "Create an Admin Choice Flow and upload its MP4 video."
              : "Content will appear here when it reaches this catalogue category."}
          </span>
        </div>
      ) : (
        <div className="vr-list">
          {flows.map((flow) => (
            <article className="published-row" key={flow.id}>
              <button className="vr-row" onClick={() => navigate({ video: flow.id })}>
                <VideoThumbnail key={flow.playbackUrl} video={flow} />
                <span className="vr-name"><strong>{flow.title}</strong><small>{artist(flow)}{sourceTitle(flow) && " · " + sourceTitle(flow)}</small>
                  <small className="pf-counts">{flow._count.views} views · {flow._count.likes} likes · {flow._count.comments} comments</small>
                  {flow.description && <em>{flow.description}</em>}
                </span>
                <span className="vr-category">{flow.category.replaceAll("_", " ")}</span>
                <span className="vr-date">{dateTime(flow.publishedAt)}</span>
                <span className={status === "ARCHIVED" ? "vr-pill" : "vr-pill approved"}>{status === "ARCHIVED" ? "Hidden" : "Visible"}</span>
              </button>
              <div className="published-card-actions">
                <button title="Edit details" aria-label={`Edit ${flow.title}`}
                  onClick={() => openEditForm(flow)}
                  disabled={working}
                >
                  <Edit3 size={15} />
                </button>

                <button title={status === "ARCHIVED" ? "Restore" : "Hide"}
                  aria-label={`${status === "ARCHIVED" ? "Restore" : "Hide"} ${flow.title}`}
                  onClick={() => void changeArchiveStatus(flow)}
                  disabled={working}
                >
                  {flow.status === "ARCHIVED" ? (
                    <RotateCcw size={15} />
                  ) : (
                    <Archive size={15} />
                  )}
                </button>

                  <button
                    title="Delete" aria-label={`Delete ${flow.title}`} className="published-delete-button"
                    onClick={() => void deleteFlow(flow)}
                    disabled={working}
                  >
                    <Trash2 size={15} />
                  </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 0 && <VideoPages page={page}
        total={pagination.total} pages={pagination.totalPages} change={value => navigate({ page: value })} />}
      </>}
      {selected && <VideoStudio key={selected} video={current || { id: selected }}
        status={status} close={close} busy={working} management={video => {
          const flow = video as Flow;
          if (flow.status === "DRAFT") return null;
          return <div className="pf-management">
            <p>Published {dateTime(flow.publishedAt)} · {flow.status === "ARCHIVED" ? "Hidden" : "Visible"}</p>
            <p>{flow._count.views} views · {flow.uniqueViewers} unique viewers · {flow._count.likes} likes · {flow._count.comments} comments</p>
            <div className="published-toolbar-actions">
              <button className="vr-btn" disabled={working} onClick={() => openEditForm(flow)}>Edit details</button>
              <button className="vr-btn" disabled={working} onClick={() => void changeArchiveStatus(flow)}>
                {flow.status === "ARCHIVED" ? "Restore" : "Hide"}</button>
              <button className="vr-btn" disabled={working} onClick={() => filter(flow.id)}>Manage comments</button>
              <button className="vr-btn danger" disabled={working} onClick={() => void deleteFlow(flow)}>Delete permanently</button>
            </div>
            {error && <p role="alert">{error}</p>}
            <h4>Recent activity</h4>
            {flow.recent?.map((item, i) => <p key={i}>{item.kind} · {dateTime(item.at + "Z")}</p>) ?? <p>No activity yet</p>}
          </div>;
        }} />}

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
