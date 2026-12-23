import { randomUUID } from "node:crypto";
import { ArtistStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import {
  createB2UploadUrl,
  createB2DownloadUrl,
  getB2ObjectMetadata,
  deleteB2Object,
} from "../../services/b2-storage.service.js";

import type {
  createArtistSchema,
  updateArtistSchema,
  createArtistPhotoUploadSchema,
  confirmArtistPhotoUploadSchema,
} from "./artist-admin.schema.js";

type CreateArtistInput = ReturnType<typeof createArtistSchema.parse>;
type UpdateArtistInput = ReturnType<typeof updateArtistSchema.parse>;
type PhotoUploadInput = ReturnType<typeof createArtistPhotoUploadSchema.parse>;
type PhotoConfirmInput = ReturnType<typeof confirmArtistPhotoUploadSchema.parse>;

const MAX_PHOTO_SIZE = 10 * 1024 * 1024;
const PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

function createSlugBase(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "artist";
}

async function createUniqueSlug(name: string) {
  const base = createSlugBase(name);
  let slug = base;
  let suffix = 2;

  while (await prisma.artist.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

function getPhotoContentType(objectKey: string) {
  const extension = objectKey.split(".").pop()?.toLowerCase();

  const types: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };

  return extension ? types[extension] : undefined;
}

async function verifyArtistPhoto(
  objectKey: string,
  contentType?: string,
  fileSizeBytes?: number,
) {
  if (!objectKey.startsWith("artists/avatars/")) {
    throw new Error("Invalid artist photo storage key.");
  }

  const inferredType = getPhotoContentType(objectKey);

  if (!inferredType || (contentType && inferredType !== contentType)) {
    throw new Error("Unsupported artist photo format.");
  }

  const metadata = await getB2ObjectMetadata(objectKey);

  if (!metadata) {
    throw new Error("Uploaded artist photo was not found in storage.");
  }

  if (metadata.contentType?.toLowerCase() !== inferredType) {
    throw new Error("Uploaded artist photo content type does not match.");
  }

  if (fileSizeBytes !== undefined && metadata.contentLength !== fileSizeBytes) {
    throw new Error("Uploaded artist photo size does not match.");
  }
}

async function signArtistPhoto(objectKey: string) {
  const contentType = getPhotoContentType(objectKey);

  if (!contentType) {
    throw new Error("Unsupported artist photo format.");
  }

  return createB2DownloadUrl({
    objectKey,
    contentType,
    expiresInSeconds: 300,
  });
}

export async function listAdminArtists() {
  const artists = await prisma.artist.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      bio: true,
      status: true,
      avatarImageKey: true,
      coverImageKey: true,
      createdAt: true,
      updatedAt: true,
      genres: { select: { id: true, name: true, slug: true } },
      moods: { select: { id: true, name: true, slug: true } },
      _count: {
        select: {
          songs: true,
          applications: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  return Promise.all(
    artists.map(async (artist) => ({
      ...artist,
      avatarImageUrl: artist.avatarImageKey
        ? await signArtistPhoto(artist.avatarImageKey).catch(() => null)
        : null,
    })),
  );
}

export async function getAdminArtistById(artistId: string) {
  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: {
      id: true,
      name: true,
      slug: true,
      bio: true,
      status: true,
      ownerUserId: true,
      avatarImageKey: true,
      coverImageKey: true,
      createdAt: true,
      updatedAt: true,
      genres: { select: { id: true, name: true, slug: true } },
      moods: { select: { id: true, name: true, slug: true } },
      _count: {
        select: {
          songs: true,
          applications: true,
        },
      },
    },
  });

  if (!artist) {
    throw new Error("Artist not found.");
  }

  return artist;
}

export async function createAdminArtist(input: CreateArtistInput) {
  if (input.avatarImageKey) {
    await verifyArtistPhoto(input.avatarImageKey);
  }

  const slug = await createUniqueSlug(input.name);

  return prisma.artist.create({
    data: {
      name: input.name,
      slug,
      bio: input.bio ?? null,
      avatarImageKey: input.avatarImageKey ?? null,
      status: ArtistStatus.ACTIVE,
    },
  });
}

export async function updateAdminArtist(
  artistId: string,
  input: UpdateArtistInput,
) {
  const existing = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Artist not found.");
  }

  if (input.avatarImageKey) {
    await verifyArtistPhoto(input.avatarImageKey);
  }

  const data: {
    name?: string;
    slug?: string;
    bio?: string | null;
    avatarImageKey?: string | null;
  } = {};

  if (input.name !== undefined) {
    data.name = input.name;
    data.slug = await createUniqueSlug(input.name);
  }

  if (input.bio !== undefined) {
    data.bio = input.bio;
  }

  if (input.avatarImageKey !== undefined) {
    data.avatarImageKey = input.avatarImageKey;
  }

  return prisma.artist.update({
    where: { id: artistId },
    data,
  });
}

export async function updateAdminArtistStatus(
  artistId: string,
  status: ArtistStatus,
) {
  const existing = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Artist not found.");
  }

  return prisma.artist.update({
    where: { id: artistId },
    data: { status },
  });
}


export async function deleteAdminArtist(artistId: string) {
  const deletedArtist = await prisma.$transaction(async (tx) => {
    const artist = await tx.artist.findUnique({
      where: { id: artistId },
      select: {
        id: true,
        name: true,
        avatarImageKey: true,
        coverImageKey: true,
        _count: {
          select: {
            submissions: true,
          },
        },
      },
    });

    if (!artist) throw new Error("Artist not found.");

    if (artist._count.submissions > 0) {
      throw new Error(
        `Cannot delete ${artist.name}. It has ${artist._count.submissions} song submission record(s). Preserve that submission history or resolve it first.`,
      );
    }

    // SongArtist uses onDelete: Cascade. Deleting the artist removes only
    // artist-credit links; the catalogue songs themselves remain untouched.
    await tx.artist.delete({ where: { id: artistId } });

    return {
      name: artist.name,
      imageKeys: [artist.avatarImageKey, artist.coverImageKey].filter(
        (key): key is string => Boolean(key),
      ),
    };
  });

  const uniqueImageKeys = [...new Set(deletedArtist.imageKeys)];

  const cleanupResults = await Promise.allSettled(
    uniqueImageKeys.map((objectKey) => deleteB2Object(objectKey)),
  );

  return {
    name: deletedArtist.name,
    deleted: true,
    storageCleanupFailed: cleanupResults.filter(
      (result) => result.status === "rejected",
    ).length,
  };
}

export async function createAdminArtistPhotoUpload(input: PhotoUploadInput) {
  if (input.fileSizeBytes > MAX_PHOTO_SIZE) {
    throw new Error("Artist photo cannot exceed 10 MB.");
  }

  const extension = PHOTO_TYPES[input.contentType];
  const objectKey = `artists/avatars/${randomUUID()}.${extension}`;

  const uploadUrl = await createB2UploadUrl({
    objectKey,
    contentType: input.contentType,
    contentLengthBytes: input.fileSizeBytes,
    expiresInSeconds: 300,
  });

  return {
    objectKey,
    uploadUrl,
    expiresInSeconds: 300,
    requiredHeaders: {
      "Content-Type": input.contentType,
      "Content-Length": String(input.fileSizeBytes),
    },
  };
}

export async function confirmAdminArtistPhotoUpload(input: PhotoConfirmInput) {
  await verifyArtistPhoto(
    input.objectKey,
    input.contentType,
    input.fileSizeBytes,
  );

  return {
    objectKey: input.objectKey,
    confirmed: true,
  };
}

export async function getAdminArtistPhotoPreview(artistId: string) {
  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { id: true, avatarImageKey: true },
  });

  if (!artist) {
    throw new Error("Artist not found.");
  }

  if (!artist.avatarImageKey) {
    throw new Error("This artist does not have a photo.");
  }

  const imageUrl = await signArtistPhoto(artist.avatarImageKey);

  return {
    artistId: artist.id,
    imageUrl,
    expiresInSeconds: 300,
  };
}
