import "dotenv/config";
import mongoose from "mongoose";
import cloudinary, { isCloudinaryConfigured } from "../src/config/cloudinary.js";
import StudyResource from "../src/models/StudyResource.js";

const isApply = process.argv.includes("--apply");

const authenticatedPublicId = (publicId) => {
  const lastSlash = publicId.lastIndexOf("/");
  const lastDot = publicId.lastIndexOf(".");
  const extensionIndex = lastDot > lastSlash ? lastDot : publicId.length;
  return `${publicId.slice(0, extensionIndex)}__authenticated${publicId.slice(extensionIndex)}`;
};

const migrate = async () => {
  if (!process.env.MONGO_URI) throw new Error("Database configuration is missing.");
  if (isApply && !isCloudinaryConfigured()) {
    throw new Error("Cloudinary configuration is required to apply this migration.");
  }
  await mongoose.connect(process.env.MONGO_URI);

  let candidates = 0;
  let migrated = 0;
  let skipped = 0;
  const resources = StudyResource.find().select("+filePublicId").cursor();
  for await (const resource of resources) {
    if (!resource.filePublicId) {
      skipped += 1;
      continue;
    }
    if (resource.fileUrl?.includes("/raw/authenticated/")) {
      skipped += 1;
      continue;
    }
    candidates += 1;
    if (!isApply) continue;

    const targetPublicId = authenticatedPublicId(resource.filePublicId);
    let asset;
    try {
      asset = await cloudinary.uploader.rename(
        resource.filePublicId,
        targetPublicId,
        {
          resource_type: "raw",
          type: "upload",
          to_type: "authenticated",
          invalidate: true,
        },
      );
    } catch (error) {
      if (error?.error?.http_code !== 404 && error?.http_code !== 404) throw error;
      asset = await cloudinary.api.resource(targetPublicId, {
        resource_type: "raw",
        type: "authenticated",
      });
    }
    if (!asset?.public_id || !asset?.secure_url) {
      throw new Error("Cloudinary did not confirm the authenticated asset migration.");
    }

    resource.filePublicId = asset.public_id;
    resource.fileUrl = asset.secure_url;
    await resource.save();
    migrated += 1;
  }

  if (isApply) {
    console.log(`Migrated ${migrated} study assets; skipped ${skipped}.`);
  } else {
    console.log(`Found ${candidates} public study assets; ${skipped} already private or missing an asset ID.`);
    console.log("Review the target database, then rerun with --apply to convert these assets.");
  }
};

try {
  await migrate();
} catch (error) {
  console.error("Study asset migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
