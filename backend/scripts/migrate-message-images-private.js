import "dotenv/config";
import mongoose from "mongoose";
import cloudinary, { isCloudinaryConfigured } from "../src/config/cloudinary.js";
import DirectMessage from "../src/models/DirectMessage.js";
import GroupMessage from "../src/models/GroupMessage.js";

const isApply = process.argv.includes("--apply");
const authenticatedPublicId = (publicId) => `${publicId}__authenticated`;

const migrateCollection = async ({ Model, urlField }) => {
  let candidates = 0;
  let migrated = 0;
  let missingAssetIds = 0;
  const messages = Model.find({ messageType: "IMAGE" })
    .select(`+imagePublicId +imageFormat +imageDeliveryType ${urlField}`)
    .cursor();

  for await (const message of messages) {
    if (message.imageDeliveryType === "authenticated") continue;
    if (!message.imagePublicId) {
      missingAssetIds += 1;
      continue;
    }
    candidates += 1;
    if (!isApply) continue;

    const oldPublicId = message.imagePublicId;
    const targetPublicId = authenticatedPublicId(oldPublicId);
    let asset;
    try {
      asset = await cloudinary.uploader.rename(
        oldPublicId,
        targetPublicId,
        {
          resource_type: "image",
          type: "upload",
          to_type: "authenticated",
          invalidate: true,
        },
      );
    } catch (error) {
      if (error?.error?.http_code !== 404 && error?.http_code !== 404) throw error;
      asset = await cloudinary.api.resource(targetPublicId, {
        resource_type: "image",
        type: "authenticated",
      });
    }
    if (!asset?.public_id || !asset?.secure_url || !asset?.format) {
      throw new Error("Cloudinary did not confirm the authenticated message image.");
    }

    message.imagePublicId = asset.public_id;
    message.imageFormat = asset.format;
    message.imageDeliveryType = "authenticated";
    message[urlField] = asset.secure_url;
    await message.save();
    migrated += 1;
  }
  return { candidates, migrated, missingAssetIds };
};

const migrate = async () => {
  if (!process.env.MONGO_URI) throw new Error("Database configuration is missing.");
  if (isApply && !isCloudinaryConfigured()) {
    throw new Error("Cloudinary configuration is required to apply this migration.");
  }
  await mongoose.connect(process.env.MONGO_URI);
  const directMessages = await migrateCollection({
    Model: DirectMessage,
    urlField: "imageUrl",
  });
  const groupMessages = await migrateCollection({
    Model: GroupMessage,
    urlField: "message",
  });
  const summary = { directMessages, groupMessages };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  if (!isApply) {
    process.stdout.write("Dry run only. Back up MongoDB and rerun with --apply to migrate Cloudinary assets.\n");
  }
};

try {
  await migrate();
} catch (error) {
  process.stderr.write(`Private message image migration failed: ${error.message}\n`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
