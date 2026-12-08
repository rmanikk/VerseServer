import { prisma } from "../../lib/prisma.js";
import { VERSEHANA_MOOD_SLUGS } from "../../config/versehana-catalogue.constants.js";
import { createB2DownloadUrl } from "../../services/b2-storage.service.js";

const IMAGE_CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const IMAGE_URL_EXPIRATION = 300;

function getImageContentType(objectKey: string): string | null {
  const extension = objectKey.split(".").pop()?.toLowerCase();
  return extension ? IMAGE_CONTENT_TYPES[extension] ?? null : null;
}

async function createArtistImageUrl(objectKey: string | null) {
  if (!objectKey) {
    return null;
  }

  const contentType = getImageContentType(objectKey);

  if (!contentType) {
    return null;
  }

  return createB2DownloadUrl({
    objectKey,
    contentType,
    expiresInSeconds: IMAGE_URL_EXPIRATION,
  });
}

export async function getVerseHanaMoods() {
  const moods = await prisma.mood.findMany({
    where: {
      slug: { in: [...VERSEHANA_MOOD_SLUGS] },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      songs: {
        where: {
          status: "APPROVED",
        },
        select: {
          artists: {
            where: {
              artist: {
                status: "ACTIVE",
              },
            },
            select: {
              artist: {
                select: {
                  id: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  return moods.map(({ songs, ...mood }) => {
    const artistIds = new Set(
      songs.flatMap((song) =>
        song.artists.map((songArtist) => songArtist.artist.id),
      ),
    );

    return {
      ...mood,
      artistCount: artistIds.size,
    };
  });
}

export async function getVerseHanaMoodArtists(slug: string) {
  if (!(VERSEHANA_MOOD_SLUGS as readonly string[]).includes(slug)) {
    return null;
  }

  const mood = await prisma.mood.findUnique({
    where: {
      slug,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
    },
  });

  if (!mood) {
    return null;
  }

  const artists = await prisma.artist.findMany({
    where: {
      status: "ACTIVE",
      songs: {
        some: {
          song: {
            status: "APPROVED",
            moods: {
              some: {
                id: mood.id,
              },
            },
          },
        },
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      bio: true,
      avatarImageKey: true,
      genres: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
      songs: {
        where: {
          song: {
            status: "APPROVED",
          },
        },
        select: {
          song: {
            select: {
              moods: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      name: "asc",
    },
    take: 6,
  });

  const result = await Promise.all(
    artists.map(async ({ avatarImageKey, songs, ...artist }) => {
      const moodMap = new Map(
        songs.flatMap(({ song }) =>
          song.moods.map((songMood) => [songMood.id, songMood] as const),
        ),
      );

      return {
        ...artist,
        moods: [...moodMap.values()].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
        imageUrl: await createArtistImageUrl(avatarImageKey),
        imageUrlExpiresInSeconds: avatarImageKey
          ? IMAGE_URL_EXPIRATION
          : null,
      };
    }),
  );

  return {
    mood: {
      id: mood.id,
      name: mood.name,
      slug: mood.slug,
      description: mood.description,
    },
    artists: result,
  };
}
