import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  Edit3,
  LoaderCircle,
  Music2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";

import { apiRequest } from "../../lib/api";
import "./SongsPage.css";

type SongStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ARCHIVED";

type ArtistOption = {
  id: string;
  name: string;
  slug: string;
};

type AlbumOption = {
  id: string;
  title: string;
  slug: string;
  status: string;
};

type MetadataOptions = {
  artists: ArtistOption[];
  albums: AlbumOption[];
  genres: { id: string; name: string; slug: string }[];
  moods: { id: string; name: string; slug: string }[];
};

type Song = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: SongStatus;
  source: string;
  durationSeconds: number | null;
  releaseDate: string | null;
  language: string | null;
  isExplicit: boolean;
  publishedAt: string | null;
  createdAt: string;
  album: { id: string; title: string } | null;
  artists: {
    role: string;
    position: number;
    artist: ArtistOption;
  }[];
  genres: { id: string; name: string; slug: string }[];
  moods: { id: string; name: string; slug: string }[];
  audioAssets: {
    id: string;
    originalFilename: string;
    fileSizeBytes: string;
    contentType: string;
    status: string;
    isDefault: boolean;
    createdAt: string;
  }[];
};

type UploadResponse = {
  audioAssetId: string;
  objectKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
    "Content-Length": string;
  };
};

type SongForm = {
  title: string;
  description: string;
  durationSeconds: string;
  releaseDate: string;
  language: string;
  isExplicit: boolean;
  albumId: string;
  artistIds: string[];
  genreIds: string[];
  moodIds: string[];
  audioFile: File | null;
};

const emptyForm: SongForm = {
  title: "",
  description: "",
  durationSeconds: "",
  releaseDate: "",
  language: "Nepali",
  isExplicit: false,
  albumId: "",
  artistIds: [],
  genreIds: [],
  moodIds: [],
  audioFile: null,
};

const statusLabels: Record<SongStatus, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending review",
  APPROVED: "Published",
  REJECTED: "Rejected",
  ARCHIVED: "Archived",
};

function formatDuration(seconds: number | null) {
  if (!seconds) return "—";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatFileSize(bytes: string) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

function getReadyAsset(song: Song) {
  return song.audioAssets.find(
    (asset) => asset.status === "READY" && asset.isDefault,
  );
}

function toForm(song: Song): SongForm {
  return {
    title: song.title,
    description: song.description ?? "",
    durationSeconds: song.durationSeconds
      ? String(song.durationSeconds)
      : "",
    releaseDate: song.releaseDate
      ? new Date(song.releaseDate).toISOString().slice(0, 10)
      : "",
    language: song.language ?? "",
    isExplicit: song.isExplicit,
    albumId: song.album?.id ?? "",
    artistIds: song.artists
      .sort((a, b) => a.position - b.position)
      .map((credit) => credit.artist.id),
    genreIds: song.genres.map((genre) => genre.id),
    moodIds: song.moods.map((mood) => mood.id),
    audioFile: null,
  };
}

export default function SongsPage() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [metadata, setMetadata] = useState<MetadataOptions>({
    artists: [],
    albums: [],
    genres: [],
    moods: [],
  });
  const [loading, setLoading] = useState(true);
  const [metadataLoading, setMetadataLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [formOpen, setFormOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [form, setForm] = useState<SongForm>(emptyForm);

  const loadSongs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: "1",
        limit: "100",
      });

      if (search.trim()) params.set("search", search.trim());
      if (status !== "ALL") params.set("status", status);

      const response = await apiRequest<Song[]>(
        `/api/v1/songs/admin?${params.toString()}`,
      );

      setSongs(response.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load the song catalogue.",
      );
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  const loadMetadata = useCallback(async () => {
    setMetadataLoading(true);

    try {
      const response = await apiRequest<MetadataOptions>(
        "/api/v1/songs/admin/metadata-options",
      );
      setMetadata(response.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load artist and catalogue options.",
      );
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSongs();
  }, [loadSongs]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  const counts = useMemo(
    () => ({
      total: songs.length,
      published: songs.filter((song) => song.status === "APPROVED").length,
      drafts: songs.filter((song) => song.status === "DRAFT").length,
      archived: songs.filter((song) => song.status === "ARCHIVED").length,
    }),
    [songs],
  );

  const openCreateForm = () => {
    setEditingSong(null);
    setForm(emptyForm);
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const openEditForm = (song: Song) => {
    setEditingSong(song);
    setForm(toForm(song));
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditingSong(null);
    setForm(emptyForm);
  };

  const updateForm = <K extends keyof SongForm>(
    key: K,
    value: SongForm[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const toggleSelection = (
    key: "artistIds" | "genreIds" | "moodIds",
    id: string,
  ) => {
    setForm((current) => {
      const selected = current[key];
      return {
        ...current,
        [key]: selected.includes(id)
          ? selected.filter((item) => item !== id)
          : [...selected, id],
      };
    });
  };

  const uploadAudio = async (songId: string, file: File) => {
    if (file.type !== "audio/mpeg" && !file.name.toLowerCase().endsWith(".mp3")) {
      throw new Error("Please select an MP3 audio file.");
    }

    if (file.size > 100 * 1024 * 1024) {
      throw new Error("The MP3 file cannot exceed 100 MB.");
    }

    const uploadResponse = await apiRequest<UploadResponse>(
      "/api/v1/songs/admin/audio-upload-urls",
      {
        method: "POST",
        body: JSON.stringify({
          songId,
          originalFilename: file.name,
          contentType: "audio/mpeg",
          fileSizeBytes: file.size,
        }),
      },
    );

    const upload = uploadResponse.data;

    const storageResponse = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": upload.requiredHeaders["Content-Type"],
      },
      body: file,
    });

    if (!storageResponse.ok) {
      throw new Error(
        `Audio storage upload failed (${storageResponse.status}). The song remains a draft.`,
      );
    }

    await apiRequest(
      `/api/v1/songs/admin/audio-assets/${encodeURIComponent(
        upload.audioAssetId,
      )}/confirm`,
      { method: "POST" },
    );
  };

  const saveSong = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!form.title.trim()) {
      setError("Enter a song title.");
      return;
    }

    if (form.artistIds.length === 0) {
      setError("Select at least one artist.");
      return;
    }

    if (!editingSong && !form.audioFile) {
      setError("Choose an MP3 file to upload.");
      return;
    }

    if (
      editingSong &&
      editingSong.status === "DRAFT" &&
      !getReadyAsset(editingSong) &&
      !form.audioFile
    ) {
      setError("This draft has no ready audio. Select an MP3 file to continue.");
      return;
    }

    setSaving(true);

    try {
      const artistCredits = form.artistIds.map((artistId, index) => ({
        artistId,
        role: index === 0 ? "PRIMARY" : "FEATURED",
        position: index,
      }));

      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        durationSeconds: form.durationSeconds
          ? Number(form.durationSeconds)
          : undefined,
        releaseDate: form.releaseDate
          ? new Date(`${form.releaseDate}T00:00:00.000Z`).toISOString()
          : undefined,
        language: form.language.trim() || undefined,
        isExplicit: form.isExplicit,
        albumId: form.albumId || null,
        artistCredits,
        genreIds: form.genreIds,
        moodIds: form.moodIds,
      };

      let songId = editingSong?.id;

      if (editingSong) {
        await apiRequest(
          `/api/v1/songs/admin/${encodeURIComponent(editingSong.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
      } else {
        const response = await apiRequest<{ id: string }>(
          "/api/v1/songs/admin",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        songId = response.data.id;
      }

      if (form.audioFile && songId) {
        await uploadAudio(songId, form.audioFile);
      }

      setFormOpen(false);
      setEditingSong(null);
      setForm(emptyForm);
      setNotice(
        form.audioFile
          ? "Song saved and audio verified successfully."
          : "Song details updated successfully.",
      );
      await loadSongs();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save this song.",
      );
    } finally {
      setSaving(false);
    }
  };

  const changeSongStatus = async (
    song: Song,
    action: "archive" | "restore",
  ) => {
    const confirmed = window.confirm(
      action === "archive"
        ? `Archive "${song.title}"? It will no longer appear in the active catalogue.`
        : `Restore "${song.title}" to the published catalogue?`,
    );

    if (!confirmed) return;

    setError("");
    setNotice("");

    try {
      await apiRequest(
        `/api/v1/songs/admin/${encodeURIComponent(song.id)}/${action}`,
        { method: "PATCH" },
      );
      setNotice(
        action === "archive"
          ? "Song archived successfully."
          : "Song restored successfully.",
      );
      await loadSongs();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not ${action} this song.`,
      );
    }
  };

  return (
    <section className="songs-page">
      <div className="songs-summary">
        <article>
          <span>Loaded songs</span>
          <strong>{counts.total}</strong>
        </article>
        <article>
          <span>Published</span>
          <strong>{counts.published}</strong>
        </article>
        <article>
          <span>Drafts</span>
          <strong>{counts.drafts}</strong>
        </article>
        <article>
          <span>Archived</span>
          <strong>{counts.archived}</strong>
        </article>
      </div>

      <div className="songs-toolbar">
        <div className="songs-search">
          <Search size={17} />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") setSearch(searchInput);
            }}
            placeholder="Search songs or artists..."
          />
          <button
            type="button"
            aria-label="Search songs"
            onClick={() => setSearch(searchInput)}
          >
            Search
          </button>
        </div>

        <div className="songs-toolbar-actions">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="ALL">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING_REVIEW">Pending review</option>
            <option value="APPROVED">Published</option>
            <option value="REJECTED">Rejected</option>
            <option value="ARCHIVED">Archived</option>
          </select>

          <button
            type="button"
            className="songs-refresh"
            onClick={() => {
              void loadSongs();
              void loadMetadata();
            }}
            title="Refresh catalogue"
          >
            <RefreshCw size={16} />
          </button>

          <button
            type="button"
            className="songs-add-button"
            onClick={openCreateForm}
            disabled={metadataLoading || metadata.artists.length === 0}
          >
            <Plus size={17} />
            Add song
          </button>
        </div>
      </div>

      {error && !formOpen && (
        <div className="songs-alert error">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      {notice && (
        <div className="songs-alert success">
          <Check size={17} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="songs-table-wrap">
        {loading ? (
          <div className="songs-state">
            <LoaderCircle className="songs-spinner" size={24} />
            <span>Loading music catalogue...</span>
          </div>
        ) : songs.length === 0 ? (
          <div className="songs-state">
            <div className="songs-empty-icon">
              <Music2 size={25} />
            </div>
            <strong>No songs found</strong>
            <span>
              {search || status !== "ALL"
                ? "Try changing your search or status filter."
                : "Add your first song to the VerseServer catalogue."}
            </span>
          </div>
        ) : (
          <table className="songs-table">
            <thead>
              <tr>
                <th>Song</th>
                <th>Artist</th>
                <th>Album</th>
                <th>Duration</th>
                <th>Audio</th>
                <th>Status</th>
                <th>Added</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {songs.map((song) => {
                const readyAsset = getReadyAsset(song);

                return (
                  <tr key={song.id}>
                    <td>
                      <div className="song-title-cell">
                        <div className="song-cover-placeholder">
                          <Music2 size={17} />
                        </div>
                        <div>
                          <strong>{song.title}</strong>
                          <span>{song.language || "Language not set"}</span>
                        </div>
                        {song.isExplicit && (
                          <span className="song-explicit">E</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="song-artist-cell">
                        {song.artists.map((credit) => credit.artist.name).join(", ") ||
                          "—"}
                      </div>
                    </td>
                    <td>{song.album?.title || "—"}</td>
                    <td>{formatDuration(song.durationSeconds)}</td>
                    <td>
                      {readyAsset ? (
                        <span className="song-audio-ready">
                          <Check size={14} /> {formatFileSize(readyAsset.fileSizeBytes)}
                        </span>
                      ) : (
                        <span className="song-audio-missing">No ready audio</span>
                      )}
                    </td>
                    <td>
                      <span className={`song-status ${song.status.toLowerCase()}`}>
                        {statusLabels[song.status]}
                      </span>
                    </td>
                    <td>{formatDate(song.createdAt)}</td>
                    <td>
                      <div className="song-row-actions">
                        <button
                          type="button"
                          title="Edit song"
                          aria-label={`Edit ${song.title}`}
                          onClick={() => openEditForm(song)}
                        >
                          <Edit3 size={16} />
                        </button>
                        {song.status === "ARCHIVED" ? (
                          <button
                            type="button"
                            title="Restore song"
                            aria-label={`Restore ${song.title}`}
                            onClick={() => void changeSongStatus(song, "restore")}
                          >
                            <RefreshCw size={16} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Archive song"
                            aria-label={`Archive ${song.title}`}
                            disabled={song.source !== "ADMIN_UPLOAD"}
                            onClick={() => void changeSongStatus(song, "archive")}
                          >
                            <Archive size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="songs-table-footer">
        <span>
          Showing {songs.length} song{songs.length === 1 ? "" : "s"} from the current result set
        </span>
        <span>
          <ShieldCheck size={14} /> Connected to VerseServer API
        </span>
      </div>

      {formOpen && (
        <div className="songs-modal-backdrop" role="presentation">
          <section
            className="songs-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="songs-form-title"
          >
            <div className="songs-modal-header">
              <div>
                <span className="songs-modal-eyebrow">
                  VERSESERVER / CATALOGUE
                </span>
                <h3 id="songs-form-title">
                  {editingSong ? "Edit song" : "Add a new song"}
                </h3>
                <p>
                  {editingSong
                    ? "Update the song's catalogue information."
                    : "Create a catalogue entry and upload its MP3 audio."}
                </p>
              </div>
              <button
                type="button"
                className="songs-modal-close"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={19} />
              </button>
            </div>

            {error && (
              <div className="songs-alert error songs-form-alert">
                {error}
              </div>
            )}

            <form className="songs-form" onSubmit={saveSong}>
              <div className="songs-form-grid">
                <label className="songs-field songs-field-full">
                  <span>Song title *</span>
                  <input
                    value={form.title}
                    onChange={(event) => updateForm("title", event.target.value)}
                    maxLength={160}
                    required
                    placeholder="Enter song title"
                  />
                </label>

                <label className="songs-field">
                  <span>Language</span>
                  <input
                    value={form.language}
                    onChange={(event) => updateForm("language", event.target.value)}
                    maxLength={35}
                    placeholder="e.g. Nepali"
                  />
                </label>

                <label className="songs-field">
                  <span>Duration (seconds)</span>
                  <input
                    type="number"
                    min="1"
                    max="86400"
                    value={form.durationSeconds}
                    onChange={(event) =>
                      updateForm("durationSeconds", event.target.value)
                    }
                    placeholder="e.g. 215"
                  />
                </label>

                <label className="songs-field">
                  <span>Release date</span>
                  <input
                    type="date"
                    value={form.releaseDate}
                    onChange={(event) =>
                      updateForm("releaseDate", event.target.value)
                    }
                  />
                </label>

                <label className="songs-field">
                  <span>Album</span>
                  <select
                    value={form.albumId}
                    onChange={(event) => updateForm("albumId", event.target.value)}
                  >
                    <option value="">No album</option>
                    {metadata.albums.map((album) => (
                      <option key={album.id} value={album.id}>
                        {album.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="songs-field songs-field-full">
                  <span>Description</span>
                  <textarea
                    value={form.description}
                    onChange={(event) =>
                      updateForm("description", event.target.value)
                    }
                    maxLength={3000}
                    rows={3}
                    placeholder="Optional song description"
                  />
                </label>

                <div className="songs-field songs-field-full">
                  <span>Artists * (first selected artist is primary)</span>
                  <div className="songs-option-grid">
                    {metadata.artists.map((artist) => (
                      <label className="songs-check-option" key={artist.id}>
                        <input
                          type="checkbox"
                          checked={form.artistIds.includes(artist.id)}
                          onChange={() => toggleSelection("artistIds", artist.id)}
                        />
                        <span>{artist.name}</span>
                      </label>
                    ))}
                    {metadata.artists.length === 0 && (
                      <small>No active artists available. Add an artist first.</small>
                    )}
                  </div>
                </div>

                <div className="songs-field songs-field-full">
                  <span>Genres</span>
                  <div className="songs-option-grid">
                    {metadata.genres.map((genre) => (
                      <label className="songs-check-option" key={genre.id}>
                        <input
                          type="checkbox"
                          checked={form.genreIds.includes(genre.id)}
                          onChange={() => toggleSelection("genreIds", genre.id)}
                        />
                        <span>{genre.name}</span>
                      </label>
                    ))}
                    {metadata.genres.length === 0 && (
                      <small>No genres have been created yet.</small>
                    )}
                  </div>
                </div>

                <div className="songs-field songs-field-full">
                  <span>Moods</span>
                  <div className="songs-option-grid">
                    {metadata.moods.map((mood) => (
                      <label className="songs-check-option" key={mood.id}>
                        <input
                          type="checkbox"
                          checked={form.moodIds.includes(mood.id)}
                          onChange={() => toggleSelection("moodIds", mood.id)}
                        />
                        <span>{mood.name}</span>
                      </label>
                    ))}
                    {metadata.moods.length === 0 && (
                      <small>No moods have been created yet.</small>
                    )}
                  </div>
                </div>

                <label className="songs-explicit-option songs-field-full">
                  <input
                    type="checkbox"
                    checked={form.isExplicit}
                    onChange={(event) =>
                      updateForm("isExplicit", event.target.checked)
                    }
                  />
                  <span>Mark this song as explicit</span>
                </label>

                {(!editingSong || editingSong.status === "DRAFT") && (
                  <label className="songs-field songs-field-full songs-file-field">
                    <span>
                      MP3 audio {!editingSong || !getReadyAsset(editingSong) ? "*" : "(optional)"}
                    </span>
                    <div className="songs-file-drop">
                      <Upload size={21} />
                      <strong>
                        {form.audioFile
                          ? form.audioFile.name
                          : "Choose an MP3 file"}
                      </strong>
                      <small>MP3 only · Maximum file size 100 MB</small>
                      <input
                        type="file"
                        accept=".mp3,audio/mpeg"
                        required={
                          !editingSong ||
                          (editingSong.status === "DRAFT" &&
                            !getReadyAsset(editingSong))
                        }
                        onChange={(event) =>
                          updateForm(
                            "audioFile",
                            event.target.files?.[0] ?? null,
                          )
                        }
                      />
                    </div>
                  </label>
                )}
              </div>

              <div className="songs-form-footer">
                <button
                  type="button"
                  className="songs-cancel-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="songs-submit-button"
                  disabled={saving || metadataLoading}
                >
                  {saving ? (
                    <>
                      <LoaderCircle className="songs-spinner" size={17} />
                      Saving...
                    </>
                  ) : (
                    <>
                      {editingSong ? <Check size={17} /> : <Upload size={17} />}
                      {editingSong ? "Save changes" : "Create and upload"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
