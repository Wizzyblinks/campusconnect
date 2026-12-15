import { isValidServiceImage } from "./serviceMediaValidation.js";
import { uploadBufferToCloudinary } from "./cloudinaryUpload.js";
import cloudinary from "../config/cloudinary.js";

export const getImageUploadOptions = (privateAsset = false) => ({
  allowed_formats: ["jpg", "jpeg", "png", "webp"],
  ...(privateAsset ? { type: "authenticated", access_mode: "authenticated" } : {}),
});

export const uploadImageBuffer = async (file, folder, { privateAsset = false } = {}) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw Object.assign(new Error("Choose an image to upload."), { statusCode: 400 });
  }
  if (!isValidServiceImage(file.buffer, file.mimetype)) {
    throw Object.assign(
      new Error("Choose a valid JPG, PNG, or WebP image."),
      { statusCode: 400 },
    );
  }
  const uploaded = await uploadBufferToCloudinary({
    buffer: file.buffer,
    folder,
    resourceType: "image",
    options: getImageUploadOptions(privateAsset),
  });
  return {
    url: uploaded.url,
    publicId: uploaded.publicId,
    format: uploaded.format || file.mimetype.split("/")[1],
    deliveryType: privateAsset ? "authenticated" : "upload",
  };
};

export const createPrivateImageAccessUrl = (publicId, format, ttlSeconds = 300) => {
  if (!publicId) return "";
  if (!["jpg", "jpeg", "png", "webp"].includes(format)) {
    throw Object.assign(new Error("Private image format is unavailable."), { statusCode: 503 });
  }
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: "image",
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
  });
};
