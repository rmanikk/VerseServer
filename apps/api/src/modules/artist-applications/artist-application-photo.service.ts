
import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import {
  createB2UploadUrl,
  createB2DownloadUrl,
  getB2ObjectMetadata,
} from "../../services/b2-storage.service.js";

const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024;

const PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type PhotoContentType = keyof typeof PHOTO_TYPES;

interface CreatePhotoUploadInput {
  applicationId: string;
  applicantUserId: string;
  contentType: PhotoContentType;
  fileSizeBytes: number;
}

interface ConfirmPhotoUploadInput {
  applicantUserId: string;
}

export async function createArtistApplicationPhotoUpload(
  input: CreatePhotoUploadInput,
) {
  if (input.fileSizeBytes > MAX_PHOTO_SIZE_BYTES) {
    throw new Error("Artist photo cannot exceed 10 MB.");
  }

  const application = await prisma.artistApplication.findUnique({
    where: { id: input.applicationId },
    select: {
      id: true,
      applicantUserId: true,
      status: true,
    },
  });

  if (!application) {
    throw new Error("Artist application not found.");
  }

  if (application.applicantUserId !== input.applicantUserId) {
    throw new Error("You cannot upload a photo for this application.");
  }

  if (application.status !== "PENDING") {
    throw new Error("Only pending applications can upload photos.");
  }

  const extension = PHOTO_TYPES[input.contentType];
  const objectKey =
    `artist-applications/${application.id}/avatar/${randomUUID()}.${extension}`;

  const uploadUrl = await createB2UploadUrl({
    objectKey,
    contentType: input.contentType,
    contentLengthBytes: input.fileSizeBytes,
    expiresInSeconds: 300,
  });

  await prisma.artistApplication.update({
    where: { id: application.id },
    data: {
      photoUploadKey: objectKey,
      photoContentType: input.contentType,
      photoFileSizeBytes: BigInt(input.fileSizeBytes),
    },
  });

  return {
    applicationId: application.id,
    objectKey,
    uploadUrl,
    expiresInSeconds: 300,
    requiredHeaders: {
      "Content-Type": input.contentType,
      "Content-Length": String(input.fileSizeBytes),
    },
  };
}

export async function confirmArtistApplicationPhotoUpload(
  applicationId: string,
  input: ConfirmPhotoUploadInput,
) {
  const application = await prisma.artistApplication.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      applicantUserId: true,
      status: true,
      photoImageKey: true,
      photoUploadKey: true,
      photoContentType: true,
      photoFileSizeBytes: true,
    },
  });

  if (!application) {
    throw new Error("Artist application not found.");
  }

  if (application.applicantUserId !== input.applicantUserId) {
    throw new Error("You cannot confirm a photo for this application.");
  }

  if (application.status !== "PENDING") {
    throw new Error("Only pending applications can confirm photos.");
  }

  if (application.photoImageKey) {
    return {
      applicationId: application.id,
      photoImageKey: application.photoImageKey,
      confirmed: true,
    };
  }

  if (
    !application.photoUploadKey ||
    !application.photoContentType ||
    application.photoFileSizeBytes === null
  ) {
    throw new Error("No pending photo upload was found.");
  }

  const metadata = await getB2ObjectMetadata(
    application.photoUploadKey,
  );

  if (!metadata) {
    throw new Error("Uploaded photo was not found in storage.");
  }

  if (
    metadata.contentLength !== Number(application.photoFileSizeBytes)
  ) {
    throw new Error("Uploaded photo size does not match the requested size.");
  }

  if (metadata.contentType !== application.photoContentType) {
    throw new Error("Uploaded photo content type does not match.");
  }

  const result = await prisma.artistApplication.updateMany({
    where: {
      id: application.id,
      status: "PENDING",
      photoUploadKey: application.photoUploadKey,
      photoImageKey: null,
    },
    data: {
      photoImageKey: application.photoUploadKey,
      photoUploadKey: null,
      photoContentType: null,
      photoFileSizeBytes: null,
    },
  });

  if (result.count !== 1) {
    throw new Error("Photo confirmation could not be completed. Please retry.");
  }

  return {
    applicationId: application.id,
    photoImageKey: application.photoUploadKey,
    confirmed: true,
  };
}

export async function getArtistApplicationPhotoPreview(
  applicationId: string,
) {
  const application = await prisma.artistApplication.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      photoImageKey: true,
    },
  });

  if (!application) {
    throw new Error("Artist application not found.");
  }

  if (!application.photoImageKey) {
    throw new Error("No confirmed artist photo is available.");
  }

  const extension = application.photoImageKey
    .split(".")
    .pop()
    ?.toLowerCase();

  const contentTypes: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };

  const contentType = extension
    ? contentTypes[extension]
    : undefined;

  if (!contentType) {
    throw new Error("Unsupported artist photo format.");
  }

  const imageUrl = await createB2DownloadUrl({
    objectKey: application.photoImageKey,
    contentType,
    expiresInSeconds: 300,
  });

  return {
    applicationId: application.id,
    imageUrl,
    expiresInSeconds: 300,
  };
}
