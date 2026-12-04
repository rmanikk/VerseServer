import { useEffect, useRef, useState } from "react";
import { FolderOpen, LoaderCircle, Upload, X } from "lucide-react";

import { apiRequest } from "../../lib/api";
import "./BulkSongUploader.css";

type ArtistOption = {
  id: string;
  name: string;
  slug: string;
};

type Props = {
  artists: ArtistOption[];
  onClose: () => void;
  onComplete: () => void;
};

type UploadResponse = {
  audioAssetId: string;
  uploadUrl: string;
  requiredHeaders: {
    "Content-Type": string;
    "Content-Length": string;
  };
};

type RowStatus = "READY" | "UPLOADING" | "UPLOADED" | "FAILED";

type BulkRow = {
  id: string;
  file: File;
  title: string;
  artistId: string;
  durationSeconds: number | null;
  genreIds: string[];
  moodIds: string[];
  language: string;
  isExplicit: boolean;
  songId?: string;
  audioReady: boolean;
  status: RowStatus;
  error?: string;
};

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function getArtistFolder(file: File) {
  const parts = file.webkitRelativePath.split("/").filter(Boolean);
  return parts.length >= 3 ? parts[parts.length - 2] : "";
}

function getTitle(filename: string) {
  return filename
    .replace(/\.mp3$/i, "")
    .replace(/^\d+[\s._-]+/, "")
    .replace(/[_]+/g, " ")
    .trim();
}

function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;

    const timeout = window.setTimeout(() => finish(null), 10000);

    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      URL.revokeObjectURL(url);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      resolve(value);
    };

    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      finish(
        Number.isFinite(duration) && duration > 0
          ? Math.round(duration)
          : null,
      );
    };
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}


export default function BulkSongUploader({
  artists,
  onClose,
  onComplete,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    inputRef.current?.setAttribute("webkitdirectory", "");
    inputRef.current?.setAttribute("directory", "");
  }, []);

  const updateRow = (id: string, changes: Partial<BulkRow>) => {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, ...changes } : row,
      ),
    );
  };

  const scanFolder = async (files: FileList | null) => {
    if (!files) return;

    setError("");
    setMessage("");
    setScanning(true);

    try {
      const selected = Array.from(files).filter((file) =>
        file.name.toLowerCase().endsWith(".mp3"),
      );

      if (selected.length === 0) {
        throw new Error("No MP3 files were found in the selected folder.");
      }

      if (selected.length > 100) {
        throw new Error(
          "A batch can contain up to 100 songs. Split larger folders into smaller batches.",
        );
      }

      const nextRows: BulkRow[] = [];

      for (const file of selected) {
        if (file.size > 100 * 1024 * 1024) {
          nextRows.push({
            id: crypto.randomUUID(),
            file,
            title: getTitle(file.name),
            artistId: "",
            durationSeconds: null,
            genreIds: [],
            moodIds: [],
            language: "",
            isExplicit: false,
            audioReady: false,
            status: "FAILED",
            error: "File exceeds the 100 MB limit.",
          });
          continue;
        }

        const folder = getArtistFolder(file);
        const matchedArtist = artists.find(
          (artist) => normalize(artist.name) === normalize(folder),
        );
        const durationSeconds = await readDuration(file);

        nextRows.push({
          id: crypto.randomUUID(),
          file,
          title: getTitle(file.name),
          artistId: matchedArtist?.id ?? "",
          durationSeconds,
          genreIds: [],
          moodIds: [],
          language: "",
          isExplicit: false,
          audioReady: false,
          status: "READY",
          error: matchedArtist
            ? undefined
            : `No existing artist matches folder "${folder || "unknown"}".`,
        });
      }

      setRows(nextRows);
      setMessage(
        `${nextRows.length} MP3 file(s) scanned. Review the details before uploading.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not scan this folder.",
      );
    } finally {
      setScanning(false);
    }
  };

  const validateRows = () => {
    for (const row of rows) {
      if (!row.title.trim()) return `"${row.file.name}": enter a song title.`;
      if (!row.artistId) return `"${row.title}": select an existing artist.`;
      if (row.language.trim().length === 1) return `"${row.title}": language must contain at least 2 characters, or be left blank.`;
      if (row.file.size > 100 * 1024 * 1024) return `"${row.title}": file exceeds 100 MB.`;
    }

    return "";
  };

  const uploadBatch = async () => {
    setError("");
    setMessage("");

    if (rows.length === 0) {
      setError("Select an artist folder containing MP3 files first.");
      return;
    }

    const validationError = validateRows();
    if (validationError) {
      setError(validationError);
      return;
    }

    setProcessing(true);

    try {
      const workingRows = [...rows];

      for (let index = 0; index < workingRows.length; index += 1) {
        let row = workingRows[index];

        if (row.audioReady) continue;

        updateRow(row.id, { status: "UPLOADING", error: undefined });

        try {
          if (!row.songId) {
            const created = await apiRequest<{ id: string }>(
              "/api/v1/songs/admin",
              {
                method: "POST",
                body: JSON.stringify({
                  title: row.title.trim(),
                  durationSeconds: row.durationSeconds ?? undefined,
                  language: row.language.trim() || undefined,
                  isExplicit: row.isExplicit,
                  artistCredits: [
                    {
                      artistId: row.artistId,
                      role: "PRIMARY",
                      position: 0,
                    },
                  ],
                  genreIds: [],
                  moodIds: [],
                }),
              },
            );

            row = { ...row, songId: created.data.id };
            workingRows[index] = row;
            updateRow(row.id, { songId: row.songId });
          } else {
            await apiRequest(
              `/api/v1/songs/admin/${encodeURIComponent(row.songId)}`,
              {
                method: "PATCH",
                body: JSON.stringify({
                  title: row.title.trim(),
                  durationSeconds: row.durationSeconds,
                  language: row.language.trim() || null,
                  isExplicit: row.isExplicit,
                  artistCredits: [
                    {
                      artistId: row.artistId,
                      role: "PRIMARY",
                      position: 0,
                    },
                  ],
                  genreIds: [],
                  moodIds: [],
                }),
              },
            );
          }

          const uploadResponse = await apiRequest<UploadResponse>(
            "/api/v1/songs/admin/audio-upload-urls",
            {
              method: "POST",
              body: JSON.stringify({
                songId: row.songId,
                originalFilename: row.file.name,
                contentType: "audio/mpeg",
                fileSizeBytes: row.file.size,
              }),
            },
          );

          const upload = uploadResponse.data;
          const storageResponse = await fetch(upload.uploadUrl, {
            method: "PUT",
            headers: {
              "Content-Type": upload.requiredHeaders["Content-Type"],
            },
            body: row.file,
          });

          if (!storageResponse.ok) {
            throw new Error(
              `Storage upload failed (${storageResponse.status}).`,
            );
          }

          await apiRequest(
            `/api/v1/songs/admin/audio-assets/${encodeURIComponent(
              upload.audioAssetId,
            )}/confirm-draft`,
            { method: "POST" },
          );

          row = {
            ...row,
            audioReady: true,
            status: "UPLOADED",
            error: undefined,
          };
          workingRows[index] = row;
          updateRow(row.id, {
            audioReady: true,
            status: "UPLOADED",
            error: undefined,
          });
        } catch (err) {
          const reason =
            err instanceof Error ? err.message : "Upload failed.";

          row = { ...row, status: "FAILED", error: reason };
          workingRows[index] = row;
          updateRow(row.id, { status: "FAILED", error: reason });
        }
      }

      const incomplete = workingRows.filter(
        (row) => !row.audioReady || !row.songId,
      );

      if (incomplete.length > 0) {
        setError(
          `${incomplete.length} song(s) still need attention. Successful uploads remain drafts. Fix any issues and retry.`,
        );
        return;
      }

      setMessage(
        `All ${workingRows.length} songs were uploaded and verified. They are saved as drafts. Assign genres and moods from the Songs page before publishing.`,
      );
      onComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The batch could not be completed. You can retry.",
      );
    } finally {
      setProcessing(false);
    }
  };

  const readyCount = rows.filter((row) => row.audioReady).length;

  return (
    <div className="bulk-upload-backdrop">
      <section className="bulk-upload-modal">
        <header className="bulk-upload-header">
          <div>
            <span className="bulk-upload-eyebrow">SONG CATALOGUE</span>
            <h2>Bulk music upload</h2>
            <p>Select a folder containing one folder per existing artist.</p>
          </div>
          <button
            type="button"
            className="bulk-upload-close"
            onClick={onClose}
            disabled={processing}
            aria-label="Close bulk uploader"
          >
            <X size={19} />
          </button>
        </header>

        <div className="bulk-upload-content">
          <div className="bulk-upload-picker">
            <input
              ref={inputRef}
              type="file"
              accept=".mp3,audio/mpeg"
              multiple
              onChange={(event) => void scanFolder(event.target.files)}
              disabled={scanning || processing}
            />
            <FolderOpen size={25} />
            <strong>Select your music folder</strong>
            <span>
              Example: Music / Artist Name / Song Name.mp3
            </span>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={scanning || processing}
            >
              {scanning ? (
                <LoaderCircle className="bulk-spin" size={16} />
              ) : (
                <FolderOpen size={16} />
              )}
              Choose folder
            </button>
          </div>

          <div className="bulk-upload-info">
            Artist folders must match existing active artist names. Each MP3
            must be 100 MB or smaller. Songs are uploaded as drafts. Assign
            genres and moods later from the Songs page. Language is optional.
          </div>

          {error && <div className="bulk-upload-error">{error}</div>}
          {message && <div className="bulk-upload-message">{message}</div>}

          {rows.length > 0 && (
            <>
              <div className="bulk-upload-summary">
                <strong>{rows.length} songs found</strong>
                <span>{readyCount} audio file(s) verified</span>
              </div>

              <div className="bulk-upload-table-wrap">
                <table className="bulk-upload-table">
                  <thead>
                    <tr>
                      <th>Song and file</th>
                      <th>Artist</th>
                      <th>Duration</th>
                      <th>Language</th>
                      <th>Explicit</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td className="bulk-song-file">
                          <input
                            value={row.title}
                            onChange={(event) =>
                              updateRow(row.id, { title: event.target.value })
                            }
                            disabled={processing || row.audioReady}
                            aria-label={`Title for ${row.file.name}`}
                          />
                          <small>{row.file.name}</small>
                          {row.error && <small className="bulk-row-error">{row.error}</small>}
                        </td>
                        <td>
                          <select
                            value={row.artistId}
                            onChange={(event) =>
                              updateRow(row.id, { artistId: event.target.value })
                            }
                            disabled={processing || row.audioReady}
                          >
                            <option value="">Select artist</option>
                            {artists.map((artist) => (
                              <option key={artist.id} value={artist.id}>
                                {artist.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {row.durationSeconds == null
                            ? "—"
                            : `${Math.floor(row.durationSeconds / 60)}:${String(row.durationSeconds % 60).padStart(2, "0")}`}
                        </td>
                        <td>
                          <input
                            className="bulk-language-input"
                            value={row.language}
                            onChange={(event) =>
                              updateRow(row.id, { language: event.target.value })
                            }
                            placeholder="Optional"
                            disabled={processing || row.audioReady}
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={row.isExplicit}
                            onChange={(event) =>
                              updateRow(row.id, { isExplicit: event.target.checked })
                            }
                            disabled={processing || row.audioReady}
                            aria-label={`Explicit content for ${row.title}`}
                          />
                        </td>
                        <td>
                          <span className={`bulk-status ${row.status.toLowerCase()}`}>
                            {row.status === "UPLOADING"
                              ? "Uploading"
                              : row.status === "UPLOADED"
                                ? "Verified"
                                : row.status === "FAILED"
                                  ? "Failed"
                                  : "Ready"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

        </div>

        <footer className="bulk-upload-footer">
          <span>
            {rows.length > 0
              ? `${readyCount}/${rows.length} verified`
              : "No files selected"}
          </span>
          <div>
            <button
              type="button"
              className="bulk-secondary-button"
              onClick={onClose}
              disabled={processing}
            >
              Cancel
            </button>
            <button
              type="button"
              className="bulk-primary-button"
              onClick={() => void uploadBatch()}
              disabled={
                processing ||
                scanning ||
                rows.length === 0
              }
            >
              {processing ? (
                <LoaderCircle className="bulk-spin" size={16} />
              ) : (
                <Upload size={16} />
              )}
              {processing ? "Uploading batch..." : "Upload as drafts"}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
