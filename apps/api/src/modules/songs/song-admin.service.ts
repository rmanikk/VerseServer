import { randomUUID } from "node:crypto";

import {
  AudioAssetStatus,
  ArtistStatus,
  SongSource,
  SongStatus,
} from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";

import {
  createB2UploadUrl,
  getB2ObjectMetadata,
  deleteB2Object,
} from "../../services/b2-storage.service.js";

import type {
  CreateAdminSongInput,
  CreateAdminSongUploadInput,
  UpdateAdminSongInput,
} from "./song-admin.schema.js";

const MAX_AUDIO_SIZE = 100 * 1024 * 1024;
const AUDIO_CONTENT_TYPE = "audio/mpeg";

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
      where: { id: { in: input.genreIds } },
      select: { id: true },
    });

    if (genres.length !== input.genreIds.length) {
      throw new Error("One or more selected genres were not found.");
    }
  }

  if (input.moodIds?.length) {
    const moods = await prisma.mood.findMany({
      where: { id: { in: input.moodIds } },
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

  const where = {
    ...(input?.status ? { status: input.status } : {}),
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

  const [songs, total] = await prisma.$transaction([
    prisma.song.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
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
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.song.count({ where }),
  ]);

  return {
    songs: songs.map((song) => ({
      ...song,
      audioAssets: song.audioAssets.map((asset) => ({
        ...asset,
        fileSizeBytes: asset.fileSizeBytes.toString(),
      })),
    })),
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
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.mood.findMany({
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
      durationSeconds: true,
      releaseDate: true,
      language: true,
      isExplicit: true,
      updatedAt: true,
    },
  });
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
    throw new Error("Song not found.");
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("Artist-submitted songs cannot be archived through this endpoint.");
  }

  if (song.status === SongStatus.ARCHIVED) {
    throw new Error("Song is already archived.");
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
    throw new Error("Song not found.");
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error("Artist-submitted songs cannot be restored through this endpoint.");
  }

  if (song.status !== SongStatus.ARCHIVED) {
    throw new Error("Only archived songs can be restored.");
  }

  if (song.audioAssets.length === 0) {
    throw new Error("This song has no ready audio asset and cannot be republished.");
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
/**
 * Permanently deletes an archived, admin-managed song.
 *
 * Artist-submitted songs and songs with submission history are protected.
 * B2 objects are removed before the database record is deleted.
 */
export async function permanentlyDeleteAdminSong(songId: string) {
  const song = await prisma.song.findUnique({
    where: { id: songId },
    select: {
      id: true,
      title: true,
      source: true,
      status: true,
      coverImageKey: true,
      audioAssets: {
        select: {
          objectKey: true,
        },
      },
      submissions: {
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!song) {
    throw new Error("Song not found.");
  }

  if (song.source !== SongSource.ADMIN_UPLOAD) {
    throw new Error(
      "Artist-submitted songs cannot be permanently deleted here.",
    );
  }

  if (song.status !== SongStatus.ARCHIVED) {
    throw new Error(
      "Only archived songs can be permanently deleted.",
    );
  }

  if (song.submissions.length > 0) {
    throw new Error(
      "This song has submission records and cannot be permanently deleted.",
    );
  }

  // Collect unique storage keys.
  const objectKeys = new Set<string>();

  for (const asset of song.audioAssets) {
    if (asset.objectKey) {
      objectKeys.add(asset.objectKey);
    }
  }

  if (song.coverImageKey) {
    objectKeys.add(song.coverImageKey);
  }

  // Remove storage objects before deleting the database record.
  // If B2 fails, the database record remains available for retry.
  for (const objectKey of objectKeys) {
    await deleteB2Object(objectKey);
  }

  // Prisma relations use cascade or SetNull as defined in schema.prisma.
  await prisma.song.delete({
    where: { id: songId },
  });

  return {
    id: song.id,
    title: song.title,
    deleted: true,
  };
}