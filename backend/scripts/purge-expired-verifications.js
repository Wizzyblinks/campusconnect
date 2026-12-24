import "dotenv/config";
import connectDB from "../src/config/db.js";
import Verification from "../src/models/Verification.js";
import cloudinary from "../src/config/cloudinary.js";

await connectDB();

const expired = await Verification.find({
  documentRetainUntil: { $lte: new Date() },
  documentPublicId: { $ne: "" },
}).select("+documentPublicId");

let removed = 0;
for (const verification of expired) {
  try {
    await cloudinary.uploader.destroy(verification.documentPublicId, {
      resource_type: "image",
      type: "authenticated",
      invalidate: true,
    });
    verification.documentUrl = "";
    verification.documentPublicId = "";
    verification.documentFormat = "";
    verification.duplicateSubmissionHash = "";
    verification.registrationNumber = "";
    verification.qrPayload = "";
    verification.barcodeInspection.payload = "";
    await verification.save();
    removed += 1;
  } catch (error) {
    console.error("Verification document purge failed:", error.message);
  }
}

console.log(`Purged ${removed} expired verification document(s).`);
process.exit(0);
