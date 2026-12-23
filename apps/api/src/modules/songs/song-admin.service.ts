import { randomUUID } from "node:crypto";

import {
  Prisma,
  AudioAssetStatus,
  ArtistStatus,
  SongSource,
  SongStatus,
} from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { VERSEHANA_MOOD_SLUGS } from "../../config/versehana-catalogue.constants.js";

import {
  createB2UploadUrl,
  createB2DownloadUrl,
  getB2ObjectMetadata,
  deleteB2Object,
} from "../../services/b2-storage.service.js";

import type {
  CreateAdminSongInput,
  CreateAdminSongUploadInput,
  UpdateAdminSongInput,
  CreateAdminSongCoverUploadInput,
  ConfirmAdminSongCoverUploadInput,
} from "./song-admin.schema.js";

const MAX_AUDIO_SIZE = 100 * 1024 * 1024;
const AUDIO_CONTENT_TYPE = "audio/mpeg";

const MAX_COVER_SIZE = 2 * 1024 * 1024;
const COVER_CONTENT_TYPE = "image/webp";

async function createSongCoverUrl(objectKey: string | null) {
  if (!objectKey) return null;

  return createB2DownloadUrl({
    objectKey,
    contentType: COVER_CONTENT_TYPE,
    expiresInSeconds: 300,
  });
}

const VERSEHANA_GENRE_SLUGS = [
  "electronic",
  "hip-hop",
  "pop",
  "rock",
  "r-and-b",
  "jazz",
  "classical",
  "lo-fi",
  "metal",
  "indie",
] as const;

function createSlugBase(title: string) {
  return (
    title
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "song"
  );
}

async function createUniqueSongSlug(title: string) {
  const base = createSlugBase(title);
  let slug = base;
  let suffix = 2;

  while (
    await prisma.song.findUnique({
      where: { slug },
      select: { id: true },
    })
  ) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

async function validateSongRelations(input: {
  artistCredits?: CreateAdminSongInput["artistCredits"];
  genreIds?: string[];
  moodIds?: string[];
}) {
  if (input.artistCredits?.length) {
    const artistIds = input.artistCredits.map((credit) => credit.artistId);

    const artists = await prisma.artist.findMany({
      where: {
        id: { in: artistIds },
        status: ArtistStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (artists.length !== artistIds.length) {
      throw new Error("One or more selected artists are unavailable.");
    }
  }

  if (input.genreIds?.length) {
    const genres = await prisma.genre.findMany({
      where: {
        id: { in: input.genreIds },
        slug: { in: [...VERSEHANA_GENRE_SLUGS] },
      },
      select: { id: true },
    });

    if (genres.length !== input.genreIds.length) {
      throw new Error("One or more selected genres were not found.");
    }
  }

  if (input.moodIds?.length) {
    const moods = await prisma.mood.findMany({
      where: {
        id: { in: input.moodIds },
        slug: { in: [...VERSEHANA_MOOD_SLUGS] },
      },
      select: { id: true },
    });

    if (moods.length !== input.moodIds.length) {
      throw new Error("One or more selected moods were not found.");
    }
  }
}

export async function listAdminSongs(input?: {
  search?: string;
  status?: SongStatus;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, input?.page ?? 1);
  const limit = Math.min(100, Math.max(1, input?.limit ?? 20));

  const searchWhere = {
    ...(input?.search
      ? {
          OR: [
            { title: { contains: input.search, mode: "insensitive" as const } },
            {
              artists: {
                some: {
                  artist: {
                    name: {
                      contains: input.search,
                      mode: "insensitive" as const,
                    },
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const where = { ...searchWhere, status: input?.status };
  const [songs, grouped] = await prisma.$transaction([
    prisma.song.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        lyrics: true,
        romanizedLyrics: true,
        coverImageKey: true,
        status: true,
        source: true,
        durationSeconds: true,
        releaseDate: true,
        language: true,
        isExplicit: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
        artists: {
          orderBy: { position: "asc" },
          select: {
            role: true,
            position: true,
            artist: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        genres: {
          select: { id: true, name: true, slug: true },
        },
        moods: {
          select: { id: true, name: true, slug: true },
        },
        audioAssets: {
          select: {
            id: true,
            originalFilename: true,
            fileSizeBytes: true,
            contentType: true,
            status: true,
            isDefault: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.song.groupBy({
      by: ["status"],
      where: searchWhere,
      _count: { _all: true },
    }),
  ], { isolationLevel: "RepeatableRead" });

  const byStatus = new Map(grouped.map((group) => [group.status, group._count._all]));
  const counts = {
    total: grouped.reduce((sum, group) => sum + group._count._all, 0),
    published: byStatus.get("APPROVED") ?? 0,
    drafts: byStatus.get("DRAFT") ?? 0,
    archived: byStatus.get("ARCHIVED") ?? 0,
  };
  const total = input?.status ? byStatus.get(input.status) ?? 0 : counts.total;

  return {
    counts,
    songs: await Promise.all(
      songs.map(async (song) => {
        const { coverImageKey, ...songData } = song;

        return {
          ...songData,
          coverImageUrl: await createSongCoverUrl(coverImageKey),
          audioAssets: song.audioAssets.map((asset) => ({
            ...asset,
            fileSizeBytes: asset.fileSizeBytes.toString(),
          })),
        };
      }),
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getAdminSongMetadataOptions() {
  const [artists, genres, moods] = await Promise.all([
    prisma.artist.findMany({
      where: { status: ArtistStatus.ACTIVE },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.genre.findMany({
      where: {
        slug: { in: [...VERSEHANA_GENRE_SLUGS] },
      },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.mood.findMany({
      where: {
        slug: { in: [...VERSEHANA_MOOD_SLUGS] },
      },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return { artists, genres, moods };
}

export async function createAdminSong(input: CreateAdminSongInput) {
  await validateSongRelations(input);

  const slug = await createUniqueSongSlug(input.title);

  return prisma.song.create({
    data: {
      title: input.title,
      slug,
      description: input.description ?? null,
      lyrics: input.lyrics,
      romanizedLyrics: input.romanizedLyrics,
      durationSeconds: input.durationSeconds ?? null,
      releaseDate: input.releaseDate ? new Date(input.releaseDate) : null,
      language: input.language ?? null,
      isExplicit: input.isExplicit,
      status: SongStatus.DRAFT,
      source: SongSource.ADMIN_UPLOAD,
      artists: {
        create: input.artistCredits.map((credit) => ({
          artistId: credit.artistId,
          role: credit.role,
          position: credit.position,
        })),
      },
      genres: {
        connect: input.genreIds.map((id) => ({ id })),
      },
      moods: {
        connect: input.moodIds.map((id) => ({ id })),
      },
    },
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      source: true,
      createdAt: true,
    },
  });
}

export async function createAdminSongAudioUpload(
  input: CreateAdminSongUploadInput,
) {
  if (input.fileSizeBytes > MAX_AUDIO_SIZE) {
    throw new Error("Audio file cannot exceed 100 MB.");
  }

  if (input.contentType !== AUDIO_CONTENT_TYPE) {
    throw new Error("Only MP3 audio files are supported.");
  }

  const song = await prisma.song.findUnique({
    where: { id: input.songId },
    select: {
      id: true,
      source: true,
      status: true,
    },
  });

  if (!song) {
    throw new Error("Song not found.");
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("This upload endpoint is only for admin-created songs.");
  }

  if (song.status !== SongStatus.DRAFT) {
    throw new Error("Audio can only be uploaded to a draft song.");
  }

  const objectKey = `songs/audio/${song.id}/${randomUUID()}.mp3`;

  const asset = await prisma.audioAsset.create({
    data: {
      songId: song.id,
      storageProvider: "b2",
      bucketName: env.B2_BUCKET_NAME,
      objectKey,
      originalFilename: input.originalFilename,
      contentType: AUDIO_CONTENT_TYPE,
      fileSizeBytes: BigInt(input.fileSizeBytes),
      status: AudioAssetStatus.UPLOADING,
      isDefault: false,
    },
    select: {
      id: true,
      objectKey: true,
    },
  });

  try {
    const uploadUrl = await createB2UploadUrl({
      objectKey,
      contentType: AUDIO_CONTENT_TYPE,
      contentLengthBytes: input.fileSizeBytes,
      expiresInSeconds: 300,
    });

    return {
      audioAssetId: asset.id,
      objectKey: asset.objectKey,
      uploadUrl,
      expiresInSeconds: 300,
      requiredHeaders: {
        "Content-Type": AUDIO_CONTENT_TYPE,
        "Content-Length": String(input.fileSizeBytes),
      },
    };
  } catch (error) {
    await prisma.audioAsset.update({
      where: { id: asset.id },
      data: { status: AudioAssetStatus.FAILED },
    });

    throw error;
  }
}

export async function confirmAdminSongAudioUpload(audioAssetId: string) {
  const asset = await prisma.audioAsset.findUnique({
    where: { id: audioAssetId },
    select: {
      id: true,
      songId: true,
      objectKey: true,
      bucketName: true,
      contentType: true,
      fileSizeBytes: true,
      status: true,
      song: {
        select: {
          id: true,
          source: true,
          status: true,
        },
      },
    },
  });

  if (!asset) {
    throw new Error("Audio asset not found.");
  }

  if (asset.song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("This audio asset does not belong to an admin-created song.");
  }

  if (asset.song.status !== SongStatus.DRAFT) {
    throw new Error("This song is no longer awaiting an audio upload.");
  }

  if (asset.status !== AudioAssetStatus.UPLOADING) {
    throw new Error("This audio upload has already been processed.");
  }

  if (asset.bucketName !== env.B2_BUCKET_NAME) {
    throw new Error("Audio asset bucket does not match the configured bucket.");
  }

  const metadata = await getB2ObjectMetadata(asset.objectKey);

  if (!metadata) {
    throw new Error("Uploaded audio file was not found in storage.");
  }

  if (metadata.contentLength !== Number(asset.fileSizeBytes)) {
    throw new Error("Uploaded audio file size does not match.");
  }

  if (metadata.contentType?.toLowerCase() !== AUDIO_CONTENT_TYPE) {
    throw new Error("Uploaded audio file is not a valid MP3 content type.");
  }

  return prisma.$transaction(async (tx) => {
    await tx.audioAsset.updateMany({
      where: {
        songId: asset.songId,
        id: { not: asset.id },
        isDefault: true,
      },
      data: {
        isDefault: false,
      },
    });

    const updatedAsset = await tx.audioAsset.updateMany({
      where: {
        id: asset.id,
        status: AudioAssetStatus.UPLOADING,
      },
      data: {
        status: AudioAssetStatus.READY,
        isDefault: true,
      },
    });

    if (updatedAsset.count !== 1) {
      throw new Error("Audio upload was already processed.");
    }

    const updatedSong = await tx.song.updateMany({
      where: {
        id: asset.songId,
        source: SongSource.ADMIN_UPLOAD,
        status: SongStatus.DRAFT,
      },
      data: {
        status: SongStatus.APPROVED,
        publishedAt: new Date(),
      },
    });

    if (updatedSong.count !== 1) {
      throw new Error("Song could not be published. Please check its status.");
    }

    return {
      songId: asset.songId,
      audioAssetId: asset.id,
      confirmed: true,
      published: true,
    };
  });
}


export async function confirmAdminSongAudioUploadAsDraft(
  audioAssetId: string,
) {
  const asset = await prisma.audioAsset.findUnique({
    where: { id: audioAssetId },
    select: {
      id: true,
      songId: true,
      objectKey: true,
      bucketName: true,
      contentType: true,
      fileSizeBytes: true,
      status: true,
      song: {
        select: {
          id: true,
          source: true,
          status: true,
        },
      },
    },
  });

  if (!asset) {
    throw new Error("Audio asset not found.");
  }

  if (asset.song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("This audio asset does not belong to an admin-created song.");
  }

  if (asset.song.status !== SongStatus.DRAFT) {
    throw new Error("This song is no longer awaiting a bulk audio upload.");
  }

  if (asset.status !== AudioAssetStatus.UPLOADING) {
    throw new Error("This audio upload has already been processed.");
  }

  if (asset.bucketName !== env.B2_BUCKET_NAME) {
    throw new Error("Audio asset bucket does not match the configured bucket.");
  }

  if (asset.contentType !== AUDIO_CONTENT_TYPE) {
    throw new Error("Audio asset is not an MP3.");
  }

  const metadata = await getB2ObjectMetadata(asset.objectKey);

  if (!metadata) {
    throw new Error("Uploaded audio file was not found in storage.");
  }

  if (metadata.contentLength !== Number(asset.fileSizeBytes)) {
    throw new Error("Uploaded audio file size does not match.");
  }

  if (metadata.contentType?.toLowerCase() !== AUDIO_CONTENT_TYPE) {
    throw new Error("Uploaded audio file is not a valid MP3 content type.");
  }

  return prisma.$transaction(async (tx) => {
    const updatedAsset = await tx.audioAsset.updateMany({
      where: {
        id: asset.id,
        songId: asset.songId,
        status: AudioAssetStatus.UPLOADING,
      },
      data: {
        status: AudioAssetStatus.READY,
        isDefault: true,
      },
    });

    if (updatedAsset.count !== 1) {
      throw new Error("Audio upload was already processed.");
    }

    return {
      songId: asset.songId,
      audioAssetId: asset.id,
      confirmed: true,
      published: false,
    };
  });
}

export async function bulkPublishAdminSongs(songIds: string[]) {
  const uniqueSongIds = [...new Set(songIds)];

  if (uniqueSongIds.length !== songIds.length) {
    throw new Error("Duplicate song IDs are not allowed.");
  }

  if (uniqueSongIds.length === 0) {
    throw new Error("Select at least one song to publish.");
  }

  return prisma.$transaction(async (tx) => {
    const songs = await tx.song.findMany({
      where: {
        id: { in: uniqueSongIds },
        source: SongSource.ADMIN_UPLOAD,
        status: SongStatus.DRAFT,
      },
      select: {
        id: true,
        lyrics: true,
        romanizedLyrics: true,
        audioAssets: {
          where: {
            status: AudioAssetStatus.READY,
            isDefault: true,
          },
          select: { id: true },
          take: 1,
        },
        genres: {
          select: { id: true },
        },
        moods: {
          select: { id: true },
        },
      },
    });

    if (songs.length !== uniqueSongIds.length) {
      throw new Error(
        "One or more songs are missing, are not admin drafts, or have already been published.",
      );
    }

    const songsMissingLyrics = songs.filter(
      (song) => !song.lyrics?.trim(),
    );

    if (songsMissingLyrics.length > 0) {
      throw new Error(
        `${songsMissingLyrics.length} song(s) need original and Romanized lyrics before publishing. Nothing was published.`,
      );
    }

    const songsWithoutReadyAudio = songs.filter(
      (song) => song.audioAssets.length === 0,
    );

    if (songsWithoutReadyAudio.length > 0) {
      throw new Error(
        `${songsWithoutReadyAudio.length} song(s) do not have a verified default audio file. Nothing was published.`,
      );
    }

    const songsMissingGenres = songs.filter(
      (song) => song.genres.length === 0,
    );

    if (songsMissingGenres.length > 0) {
      throw new Error(
        `${songsMissingGenres.length} song(s) need at least one genre. Nothing was published.`,
      );
    }

    const songsMissingMoods = songs.filter(
      (song) => song.moods.length === 0,
    );

    if (songsMissingMoods.length > 0) {
      throw new Error(
        `${songsMissingMoods.length} song(s) need at least one mood. Nothing was published.`,
      );
    }

    const publishedAt = new Date();

    const result = await tx.song.updateMany({
      where: {
        id: { in: uniqueSongIds },
        source: SongSource.ADMIN_UPLOAD,
        status: SongStatus.DRAFT,
      },
      data: {
        status: SongStatus.APPROVED,
        publishedAt,
      },
    });

    if (result.count !== uniqueSongIds.length) {
      throw new Error("The batch could not be published completely.");
    }

    return {
      published: true,
      publishedCount: result.count,
      songIds: uniqueSongIds,
      publishedAt,
    };
  });
}

export async function updateAdminSong(
  songId: string,
  input: UpdateAdminSongInput,
) {
  const existing = await prisma.song.findUnique({
    where: { id: songId },
    select: {
      id: true,
      title: true,
      source: true,
      status: true,
    },
  });

  if (!existing) {
    throw new Error("Song not found.");
  }

  if (existing.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("Artist-submitted songs cannot be edited through this endpoint.");
  }

  if (existing.status === SongStatus.ARCHIVED) {
    throw new Error("Archived songs must be restored before editing.");
  }

  await validateSongRelations(input);

  const data: {
    title?: string;
    slug?: string;
    description?: string | null;
    lyrics?: string;
    romanizedLyrics?: string;
    durationSeconds?: number | null;
    releaseDate?: Date | null;
    language?: string | null;
    isExplicit?: boolean;
    artists?: {
      deleteMany: Record<string, never>;
      create: {
        artistId: string;
        role: "PRIMARY" | "FEATURED" | "REMIXER" | "PRODUCER";
        position: number;
      }[];
    };
    genres?: { set: { id: string }[] };
    moods?: { set: { id: string }[] };
  } = {};

  if (input.title !== undefined) {
    data.title = input.title;

    if (input.title !== existing.title) {
      data.slug = await createUniqueSongSlug(input.title);
    }
  }

  if (input.description !== undefined) {
    data.description = input.description;
  }

  if (input.lyrics !== undefined) {
    data.lyrics = input.lyrics;
  }

  if (input.romanizedLyrics !== undefined) {
    data.romanizedLyrics = input.romanizedLyrics;
  }

  if (input.durationSeconds !== undefined) {
    data.durationSeconds = input.durationSeconds;
  }

  if (input.releaseDate !== undefined) {
    data.releaseDate = input.releaseDate
      ? new Date(input.releaseDate)
      : null;
  }

  if (input.language !== undefined) {
    data.language = input.language;
  }

  if (input.isExplicit !== undefined) {
    data.isExplicit = input.isExplicit;
  }

  if (input.artistCredits !== undefined) {
    data.artists = {
      deleteMany: {},
      create: input.artistCredits.map((credit) => ({
        artistId: credit.artistId,
        role: credit.role,
        position: credit.position,
      })),
    };
  }

  if (input.genreIds !== undefined) {
    data.genres = {
      set: input.genreIds.map((id) => ({ id })),
    };
  }

  if (input.moodIds !== undefined) {
    data.moods = {
      set: input.moodIds.map((id) => ({ id })),
    };
  }

  return prisma.song.update({
    where: { id: songId },
    data,
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      description: true,
      lyrics: true,
      romanizedLyrics: true,
      durationSeconds: true,
      releaseDate: true,
      language: true,
      isExplicit: true,
      updatedAt: true,
    },
  });
}

export class SongActionError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export async function archiveAdminSong(songId: string) {
  const song = await prisma.song.findUnique({
    where: { id: songId },
    select: {
      id: true,
      source: true,
      status: true,
    },
  });

  if (!song) {
    throw new SongActionError("Song not found.", 404);
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new SongActionError("Artist-submitted songs cannot be archived through this endpoint.");
  }

  if (song.status === SongStatus.ARCHIVED) {
    throw new SongActionError("Song is already archived.");
  }

  return prisma.song.update({
    where: { id: songId },
    data: {
      status: SongStatus.ARCHIVED,
      publishedAt: null,
    },
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
    },
  });
}

export async function restoreAdminSong(songId: string) {
  const song = await prisma.song.findUnique({
    where: { id: songId },
    select: {
      id: true,
      source: true,
      status: true,
      audioAssets: {
        where: { status: AudioAssetStatus.READY },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!song) {
    throw new SongActionError("Song not found.", 404);
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new SongActionError("Artist-submitted songs cannot be restored through this endpoint.");
  }

  if (song.status !== SongStatus.ARCHIVED) {
    throw new SongActionError("Only archived songs can be restored.");
  }

  if (song.audioAssets.length === 0) {
    throw new SongActionError("This song has no ready audio asset and cannot be republished.");
  }

  return prisma.song.update({
    where: { id: songId },
    data: {
      status: SongStatus.APPROVED,
      publishedAt: new Date(),
    },
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      publishedAt: true,
    },
  });
}

async function deleteSongRecords(songId: string) {
  return prisma.$transaction(async (tx) => {
    // Block new foreign-key links until the delete commits.
    await tx.$queryRaw`SELECT id FROM "Song" WHERE id = ${songId} FOR UPDATE`;
    const song = await tx.song.findUnique({
      where: { id: songId },
      select: {
        title: true,
        coverImageKey: true,
        audioAssets: {
          where: { storageProvider: "b2", bucketName: env.B2_BUCKET_NAME },
          select: { objectKey: true },
        },
      },
    });
    if (!song) throw new SongActionError("Song not found.", 404);

    // Match worker and queue-removal lock order for existing attempts.
    await tx.$queryRaw`
      SELECT j.id FROM "FlowAiJob" j
      JOIN "FlowRequest" r ON r.id = j."flowRequestId"
      WHERE r."songId" = ${songId}
      ORDER BY j.id FOR UPDATE OF j
    `;

    // Serialize with authorization and review, which update the request
    // before creating a new attempt. Keep completed history and published video.
    const requests = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "FlowRequest" WHERE "songId" = ${songId} ORDER BY id FOR UPDATE
    `;
    const ids = requests.map(({ id }) => id);
    if (ids.length) {
      const now = new Date();
      await tx.flowAiJob.updateMany({
        where: {
          flowRequestId: { in: ids },
          status: { in: ["PENDING", "SUBMITTING", "PROCESSING", "DOWNLOADING"] },
        },
        data: {
          status: "CANCELLED",
          stage: "cancelled",
          workerId: null,
          leaseExpiresAt: null,
          nextRetryAt: null,
          completedAt: now,
          errorMessage: "Source song permanently deleted.",
        },
      });
      await tx.flowRequest.updateMany({
        where: { id: { in: ids }, status: { in: ["PENDING", "APPROVED"] } },
        data: {
          status: "REJECTED",
          productionStatus: null,
          responseMessage: "Source song permanently deleted.",
          reviewedAt: now,
        },
      });
    }

    // Cascade removes credits, submissions and assets. Nullable song links
    // on requests and Flows are cleared by the database.
    await tx.song.delete({ where: { id: songId } });
    return song;
  });
}

async function deleteUnreferencedSongObject(objectKey: string) {
  // A job's audio snapshot can also be the input to a revision.
  const references = await prisma.$transaction([
    prisma.audioAsset.count({ where: { objectKey } }),
    prisma.song.count({ where: { coverImageKey: objectKey } }),
    prisma.artist.count({
      where: { OR: [{ avatarImageKey: objectKey }, { coverImageKey: objectKey }] },
    }),
    prisma.artistApplication.count({
      where: { OR: [{ photoImageKey: objectKey }, { photoUploadKey: objectKey }] },
    }),
    prisma.flowAiJob.count({
      where: { audioObjectKey: objectKey, audioBucketName: env.B2_BUCKET_NAME },
    }),
    ...(env.B2_FLOWS_BUCKET_NAME === env.B2_BUCKET_NAME
      ? [
          prisma.flow.count({ where: { videoObjectKey: objectKey } }),
          prisma.flowAiJob.count({ where: { videoObjectKey: objectKey } }),
        ]
      : []),
  ]);
  if (references.every((count) => count === 0)) await deleteB2Object(objectKey);
}

export async function permanentlyDeleteAdminSong(songId: string) {
  // Concurrent authorization may lock the request before linking the song.
  // Retry transaction conflicts before any irreversible storage operations.
  let song;
  for (let attempt = 0; ; attempt++) {
    try {
      song = await deleteSongRecords(songId);
      break;
    } catch (error) {
      const conflict = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40P01"));
      if (!conflict || attempt >= 2) throw error;
    }
  }

  const keys = new Set(song.audioAssets.map((asset) => asset.objectKey));
  if (song.coverImageKey) keys.add(song.coverImageKey);

  let cleanupFailed = false;
  for (const key of keys) {
    try {
      await deleteUnreferencedSongObject(key);
    } catch (error) {
      cleanupFailed = true;
      console.error("Song storage cleanup failed", { songId, key, error });
    }
  }
  return { id: songId, title: song.title, deleted: true, cleanupFailed };
}

export async function createAdminSongCoverUpload(
  input: CreateAdminSongCoverUploadInput,
) {
  if (input.contentType !== COVER_CONTENT_TYPE) {
    throw new Error("Song covers must be uploaded as WebP.");
  }

  if (input.fileSizeBytes > MAX_COVER_SIZE) {
    throw new Error("Cover image cannot exceed 2 MB.");
  }

  const song = await prisma.song.findUnique({
    where: { id: input.songId },
    select: { id: true, status: true },
  });

  if (!song) throw new Error("Song not found.");
  if (song.status === SongStatus.ARCHIVED) {
    throw new Error("Cannot add a cover to an archived song.");
  }

  const objectKey = `songs/covers/${song.id}/${randomUUID()}.webp`;

  const uploadUrl = await createB2UploadUrl({
    objectKey,
    contentType: COVER_CONTENT_TYPE,
    contentLengthBytes: input.fileSizeBytes,
    expiresInSeconds: 300,
  });

  return {
    objectKey,
    uploadUrl,
    expiresInSeconds: 300,
    requiredHeaders: {
      "Content-Type": COVER_CONTENT_TYPE,
      "Content-Length": String(input.fileSizeBytes),
    },
  };
}

export async function confirmAdminSongCoverUpload(
  input: ConfirmAdminSongCoverUploadInput,
) {
  if (input.fileSizeBytes > MAX_COVER_SIZE) {
    throw new Error("Cover image cannot exceed 2 MB.");
  }

  const expectedPrefix = `songs/covers/${input.songId}/`;

  if (
    !input.objectKey.startsWith(expectedPrefix) ||
    !input.objectKey.endsWith(".webp")
  ) {
    throw new Error("Invalid song cover storage key.");
  }

  const song = await prisma.song.findUnique({
    where: { id: input.songId },
    select: { id: true, status: true, coverImageKey: true },
  });

  if (!song) throw new Error("Song not found.");
  if (song.status === SongStatus.ARCHIVED) {
    throw new Error("Cannot add a cover to an archived song.");
  }

  const metadata = await getB2ObjectMetadata(input.objectKey);

  if (!metadata) {
    throw new Error("Uploaded song cover was not found in storage.");
  }
  if (metadata.contentType?.toLowerCase() !== COVER_CONTENT_TYPE) {
    throw new Error("Uploaded song cover must be WebP.");
  }
  if (metadata.contentLength !== input.fileSizeBytes) {
    throw new Error("Uploaded song cover size does not match.");
  }

  const previousKey = song.coverImageKey;

  await prisma.song.update({
    where: { id: song.id },
    data: { coverImageKey: input.objectKey },
  });

  if (previousKey && previousKey !== input.objectKey) {
    await deleteB2Object(previousKey);
  }

  return {
    songId: song.id,
    coverImageUrl: await createSongCoverUrl(input.objectKey),
  };
}

export async function removeAdminSongCover(songId: string) {
  const song = await prisma.song.findUnique({
    where: { id: songId },
    select: { id: true, status: true, coverImageKey: true },
  });

  if (!song) throw new Error("Song not found.");
  if (song.status === SongStatus.ARCHIVED) {
    throw new Error("Cannot change the cover of an archived song.");
  }

  await prisma.song.update({
    where: { id: song.id },
    data: { coverImageKey: null },
  });

  if (song.coverImageKey) {
    await deleteB2Object(song.coverImageKey);
  }

  return { songId: song.id, coverImageUrl: null };
}
