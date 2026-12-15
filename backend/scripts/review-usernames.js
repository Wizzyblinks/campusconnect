import "dotenv/config";
import connectDB from "../src/config/db.js";
import User from "../src/models/User.js";
import {
  isValidDisplayName,
  isValidUsername,
  normalizeUsername,
} from "../src/services/usernames.js";

await connectDB();

const users = await User.find({})
  .select("_id name username")
  .lean();
const invalidNames = [];
const invalidUsernames = [];
const normalizedDuplicates = new Map();

for (const user of users) {
  if (!isValidDisplayName(user.name)) {
    invalidNames.push({ id: user._id.toString(), name: user.name });
  }
  if (!isValidUsername(normalizeUsername(user.username))) {
    invalidUsernames.push({
      id: user._id.toString(),
      username: user.username || null,
    });
  }
  if (user.username) {
    const normalized = normalizeUsername(user.username);
    const ids = normalizedDuplicates.get(normalized) || [];
    ids.push(user._id.toString());
    normalizedDuplicates.set(normalized, ids);
  }
}

const duplicateUsernames = [...normalizedDuplicates.entries()]
  .filter(([, ids]) => ids.length > 1)
  .map(([username, ids]) => ({ username, ids }));

process.stdout.write(JSON.stringify({
  usersScanned: users.length,
  invalidNames,
  invalidUsernames,
  duplicateUsernames,
}, null, 2));

process.exit(0);
