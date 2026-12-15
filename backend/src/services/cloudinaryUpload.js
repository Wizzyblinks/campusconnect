import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";

export const uploadBufferToCloudinary = async ({
  buffer,
  folder,
  resourceType,
  options = {},
}) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Object.assign(new Error("Choose a file to upload."), { statusCode: 400 });
  }
  if (!isCloudinaryConfigured()) {
    throw Object.assign(new Error("File storage is unavailable right now."), { statusCode: 503 });
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: resourceType, ...options },
      (error, result) => {
        if (error) {
          reject(Object.assign(new Error("File storage upload failed."), { statusCode: 502, cause: error }));
          return;
        }
        if (!result?.secure_url || !result?.public_id) {
          reject(Object.assign(new Error("File storage did not return a secure file."), { statusCode: 502 }));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType,
          format: result.format || "",
        });
      },
    );
    stream.end(buffer);
  });
};

export default uploadBufferToCloudinary;
