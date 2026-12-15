import assert from "node:assert/strict";
import test from "node:test";
import {
  createPrivateImageAccessUrl,
  getImageUploadOptions,
  uploadImageBuffer,
} from "../src/services/cloudinaryImageUpload.js";

test("Cloudinary image uploads reject MIME types that do not match file signatures", async () => {
  await assert.rejects(
    uploadImageBuffer({
      buffer: Buffer.from("not an image"),
      mimetype: "image/png",
    }, "campus-connect/tests"),
    { statusCode: 400, message: "Choose a valid JPG, PNG, or WebP image." },
  );
});

test("Cloudinary image uploads reject unsupported image formats", async () => {
  await assert.rejects(
    uploadImageBuffer({
      buffer: Buffer.from("GIF89a"),
      mimetype: "image/gif",
    }, "campus-connect/tests"),
    { statusCode: 400 },
  );
});

test("private image URL generation requires an asset public ID", () => {
  assert.equal(createPrivateImageAccessUrl("", ""), "");
});

test("only private message image uploads use authenticated Cloudinary delivery", () => {
  assert.deepEqual(getImageUploadOptions(false), {
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
  });
  assert.deepEqual(getImageUploadOptions(true), {
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
    type: "authenticated",
    access_mode: "authenticated",
  });
  assert.throws(() => createPrivateImageAccessUrl("message/image", "gif"), {
    statusCode: 503,
  });
});
