import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Edit3,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

import { apiRequest } from "../../lib/api";
import "./ArtistsPage.css";

type ArtistStatus = "ACTIVE" | "SUSPENDED" | "INACTIVE";

type Artist = {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  status: ArtistStatus;
  avatarImageKey: string | null;
  avatarImageUrl?: string | null;
  coverImageKey: string | null;
  createdAt: string;
  updatedAt: string;
  genres?: { id: string; name: string; slug: string }[];
  moods?: { id: string; name: string; slug: string }[];
  _count?: {
    songs: number;
    applications: number;
  };
};

type PhotoUploadResponse = {
  objectKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
    "Content-Length": string;
  };
};

type ArtistFilter = "ALL" | ArtistStatus;

const filters: ArtistFilter[] = [
  "ALL",
  "ACTIVE",
  "SUSPENDED",
  "INACTIVE",
];

function StatusBadge({ status }: { status: ArtistStatus }) {
  return (
    <span className={`artist-status status-${status.toLowerCase()}`}>
      <span />
      {status === "INACTIVE" ? "ARCHIVED" : status}
    </span>
  );
}

function ArtistAvatar({ url }: { url?: string | null }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

  return (
    <div className="artist-avatar">
      {status !== "loaded" && <UserRound size={19} />}
      {url && status !== "failed" && (
        <img
          src={url}
          alt=""
          hidden={status !== "loaded"}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("failed")}
        />
      )}
    </div>
  );
}

export default function ArtistsPage() {
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ArtistFilter>("ALL");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingArtist, setEditingArtist] = useState<Artist | null>(null);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoPreview, setPhotoPreview] = useState("");

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadArtists = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest<Artist[]>("/api/v1/artists/admin");
      setArtists(response.data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load artists.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArtists();
  }, [loadArtists]);

  const filteredArtists = useMemo(() => {
    const term = search.trim().toLowerCase();

    return artists.filter((artist) => {
      const matchesStatus = filter === "ALL" || artist.status === filter;
      const matchesSearch =
        !term ||
        artist.name.toLowerCase().includes(term) ||
        artist.slug.toLowerCase().includes(term);

      return matchesStatus && matchesSearch;
    });
  }, [artists, filter, search]);

  function openCreate() {
    setEditingArtist(null);
    setName("");
    setBio("");
    setPhoto(null);
    setPhotoPreview("");
    setError("");
    setEditorOpen(true);
  }

  async function openEdit(artist: Artist) {
    setEditingArtist(artist);
    setName(artist.name);
    setBio(artist.bio ?? "");
    setPhoto(null);
    setPhotoPreview("");
    setError("");
    setEditorOpen(true);

    if (artist.avatarImageKey) {
      try {
        const response = await apiRequest<{ imageUrl: string }>(
          `/api/v1/artists/admin/${encodeURIComponent(artist.id)}/photo`,
        );
        setPhotoPreview(response.data.imageUrl);
      } catch {
        // The artist can still be edited if the preview is unavailable.
      }
    }
  }

  async function uploadArtistPhoto(artistId: string, file: File) {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      throw new Error("Choose a JPG, PNG, or WebP image.");
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new Error("Artist photo cannot exceed 10 MB.");
    }

    const uploadResponse = await apiRequest<PhotoUploadResponse>(
      "/api/v1/artists/admin/photo-upload-urls",
      {
        method: "POST",
        body: JSON.stringify({
          contentType: file.type,
          fileSizeBytes: file.size,
        }),
      },
    );

    const upload = uploadResponse.data;

    const storageResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type,
      },
      body: file,
    });

    if (!storageResponse.ok) {
      throw new Error("Photo upload to storage failed. Please try again.");
    }

    const confirmation = await apiRequest<{ objectKey: string }>(
      "/api/v1/artists/admin/photo-confirm",
      {
        method: "POST",
        body: JSON.stringify({
          objectKey: upload.objectKey,
          contentType: file.type,
          fileSizeBytes: file.size,
        }),
      },
    );

    await apiRequest<Artist>(
      `/api/v1/artists/admin/${encodeURIComponent(artistId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          avatarImageKey: confirmation.data.objectKey,
        }),
      },
    );
  }

  async function saveArtist(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim()) {
      setError("Artist name is required.");
      return;
    }

    setSaving(true);
    setError("");

    let artistId = editingArtist?.id;

    try {
      if (editingArtist) {
        await apiRequest<Artist>(
          `/api/v1/artists/admin/${encodeURIComponent(editingArtist.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              name: name.trim(),
              bio: bio.trim() || null,
            }),
          },
        );
      } else {
        const response = await apiRequest<Artist>("/api/v1/artists/admin", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            bio: bio.trim() || null,
          }),
        });

        artistId = response.data.id;
      }

      if (photo && artistId) {
        await uploadArtistPhoto(artistId, photo);
      }

      setEditorOpen(false);
      setToast({
        type: "success",
        message: editingArtist
          ? "Artist updated successfully."
          : "Artist created successfully.",
      });

      await loadArtists();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to save artist.";
      setError(message);
      setToast({ type: "error", message });
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(artist: Artist, status: ArtistStatus) {
    const action =
      status === "INACTIVE"
        ? "archive"
        : status === "SUSPENDED"
          ? "suspend"
          : "activate";

    if (
      !window.confirm(
        `Are you sure you want to ${action} "${artist.name}"?`,
      )
    ) {
      return;
    }

    setError("");

    try {
      await apiRequest<Artist>(
        `/api/v1/artists/admin/${encodeURIComponent(artist.id)}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        },
      );

      setToast({
        type: "success",
        message: `Artist ${action}d successfully.`,
      });
      await loadArtists();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to update artist status.";
      setToast({ type: "error", message });
    }
  }


  async function deleteArtist(artist: Artist) {
    const confirmed = window.confirm(
      `Permanently delete "${artist.name}"? Its song credits will be removed, but the catalogue songs will remain. Artists with submission history are protected.`,
    );

    if (!confirmed) return;

    setError("");

    try {
      const response = await apiRequest<{ message?: string }>(
        `/api/v1/artists/admin/${encodeURIComponent(artist.id)}`,
        { method: "DELETE" },
      );

      setToast({
        type: "success",
        message: response.message ?? `Artist "${artist.name}" permanently deleted.`,
      });

      await loadArtists();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to delete artist.";
      setToast({ type: "error", message });
    }
  }

  const activeCount = artists.filter((artist) => artist.status === "ACTIVE").length;
  const suspendedCount = artists.filter((artist) => artist.status === "SUSPENDED").length;
  const archivedCount = artists.filter((artist) => artist.status === "INACTIVE").length;

  return (
    <section className="artists-page">
      <div className="artists-heading">
        <div>
          <h2>Artist Management</h2>
          <p>Manage artist profiles and their catalogue presence.</p>
        </div>

        <button className="artist-primary-button" onClick={openCreate}>
          <Plus size={17} />
          Add Artist
        </button>
      </div>


      {error && !editorOpen && (
        <div className="artist-error">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}

      {toast && (
        <div className={`artist-toast artist-toast-${toast.type}`} role="status">
          {toast.type === "success" ? <Check size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="artist-stat-grid">
        <div>
          <span>Total Artists</span>
          <strong>{artists.length}</strong>
        </div>
        <div>
          <span>Active</span>
          <strong>{activeCount}</strong>
        </div>
        <div>
          <span>Suspended</span>
          <strong>{suspendedCount}</strong>
        </div>
        <div>
          <span>Archived</span>
          <strong>{archivedCount}</strong>
        </div>
      </div>

      <div className="artist-toolbar">
        <div className="artist-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search artists by name or slug..."
          />
        </div>

        <div className="artist-filter-list">
          {filters.map((item) => (
            <button
              key={item}
              className={filter === item ? "selected" : ""}
              onClick={() => setFilter(item)}
            >
              {item === "ALL" ? "All" : item === "INACTIVE" ? "Archived" : item}
            </button>
          ))}
        </div>

        <button
          className="artist-refresh-button"
          onClick={() => void loadArtists()}
          disabled={loading}
          aria-label="Refresh artists"
        >
          <RefreshCw size={16} className={loading ? "artist-spinning" : ""} />
          Refresh
        </button>
      </div>

      <div className="artist-table-wrap">
        <table className="artist-table">
          <thead>
            <tr>
              <th>Artist</th>
              <th>Status</th>
              <th>Songs</th>
              <th>Applications</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="artist-empty">
                  <LoaderCircle size={22} className="artist-spinning" />
                  Loading artists...
                </td>
              </tr>
            ) : filteredArtists.length === 0 ? (
              <tr>
                <td colSpan={6} className="artist-empty">
                  <UserRound size={24} />
                  <strong>No artists found</strong>
                  <span>Try another search or add a new artist.</span>
                </td>
              </tr>
            ) : (
              filteredArtists.map((artist) => (
                <tr key={artist.id}>
                  <td>
                    <div className="artist-identity">
                      <ArtistAvatar
                        key={artist.avatarImageUrl}
                        url={artist.avatarImageUrl}
                      />
                      <div>
                        <strong>{artist.name}</strong>
                        <span>/{artist.slug}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={artist.status} />
                  </td>
                  <td>{artist._count?.songs ?? 0}</td>
                  <td>{artist._count?.applications ?? 0}</td>
                  <td>
                    {new Date(artist.createdAt).toLocaleDateString()}
                  </td>
                  <td>
                    <div className="artist-row-actions">
                      <button
                        onClick={() => void openEdit(artist)}
                        title="Edit artist"
                      >
                        <Edit3 size={15} />
                      </button>

                      {artist.status === "ACTIVE" ? (
                        <button
                          onClick={() => void changeStatus(artist, "SUSPENDED")}
                          title="Suspend artist"
                        >
                          <ShieldCheck size={15} />
                        </button>
                      ) : (
                        <button
                          onClick={() => void changeStatus(artist, "ACTIVE")}
                          title="Activate artist"
                        >
                          <Check size={15} />
                        </button>
                      )}

                      {artist.status !== "INACTIVE" && (
                        <button
                          className="artist-archive-action"
                          onClick={() => void changeStatus(artist, "INACTIVE")}
                          title="Archive artist"
                        >
                          <X size={15} />
                        </button>
                      )}

                      <button
                        className="artist-delete-action"
                        onClick={() => void deleteArtist(artist)}
                        title="Permanently delete artist"
                        aria-label={`Permanently delete ${artist.name}`}
                      >
                        <Trash2 size={15} />
                      </button>

                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editorOpen && (
        <div
          className="artist-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setEditorOpen(false);
            }
          }}
        >
          <form className="artist-editor" onSubmit={saveArtist}>
            <div className="artist-editor-heading">
              <div>
                <h3>{editingArtist ? "Edit Artist" : "Add Artist"}</h3>
                <p>Artist profile information and photo.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
                aria-label="Close editor"
              >
                <X size={19} />
              </button>
            </div>

            {error && (
              <div className="artist-error">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <label className="artist-photo-picker">
              {photoPreview || photo ? (
                <img
                  src={photo ? URL.createObjectURL(photo) : photoPreview}
                  alt="Artist preview"
                />
              ) : (
                <div className="artist-photo-placeholder">
                  <Camera size={25} />
                  <span>Add artist photo</span>
                  <small>JPG, PNG or WebP · Maximum 10 MB</small>
                </div>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const selectedFile = event.target.files?.[0] ?? null;
                  setPhoto(selectedFile);
                }}
              />
            </label>

            <label className="artist-form-field">
              <span>Artist name *</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={160}
                required
                placeholder="Enter artist name"
              />
            </label>

            <label className="artist-form-field">
              <span>Biography</span>
              <textarea
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={3000}
                rows={5}
                placeholder="Write a short artist biography..."
              />
            </label>

            <div className="artist-editor-footer">
              <button
                type="button"
                className="artist-cancel-button"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="artist-primary-button"
                disabled={saving}
              >
                {saving ? (
                  <LoaderCircle size={16} className="artist-spinning" />
                ) : (
                  <Check size={16} />
                )}
                {saving ? "Saving..." : "Save Artist"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
