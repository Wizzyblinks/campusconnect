import "dotenv/config";
import connectDB from "../src/config/db.js";
import DirectMessage from "../src/models/DirectMessage.js";
import Conversation from "../src/models/Conversation.js";

await connectDB();

const result = await DirectMessage.updateMany(
  {
    encrypted: { $ne: true },
    $or: [
      { message: { $nin: ["", null] } },
      { imageUrl: { $nin: ["", null] } },
    ],
  },
  {
    $set: {
      legacyPlaintext: true,
      encrypted: false,
      ciphertext: "",
      ciphertextNonce: "",
      keyEnvelopes: [],
      cryptoAlgorithm: "",
    },
  },
);

const legacyConversationIds = await DirectMessage.distinct("conversation", {
  legacyPlaintext: true,
});
await Conversation.updateMany(
  {
    _id: { $in: legacyConversationIds },
    encryptionMode: { $ne: "E2EE" },
  },
  { $set: { encryptionMode: "LEGACY_PLAINTEXT" } },
);

console.log(`Marked ${result.modifiedCount} existing direct message(s) as legacy plaintext.`);
process.exit(0);
