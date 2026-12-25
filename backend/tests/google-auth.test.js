import assert from "node:assert/strict";
import test from "node:test";
import { OAuth2Client } from "google-auth-library";
import User from "../src/models/User.js";
import Institution from "../src/models/Institution.js";
import { googleAuth } from "../src/controllers/authController.js";

const responseStub = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const withAuthEnvironment = async (callback) => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalJwtSecret = process.env.JWT_SECRET;
  process.env.GOOGLE_CLIENT_ID = "test-google-client.apps.googleusercontent.com";
  process.env.JWT_SECRET = "test-only-signing-key";
  try {
    await callback();
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  }
};

const verifiedGooglePayload = {
  sub: "google-subject-1",
  email: "student@example.test",
  email_verified: true,
  name: "Google Student",
};

const mockGoogleVerification = (context, payload = verifiedGooglePayload) =>
  context.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({
    getPayload: () => payload,
  }));

const mockUserLookup = (context, lookup) =>
  context.mock.method(User, "findOne", (query) => ({
    select: async () => lookup(query),
  }));

test("Google sign-in verifies the ID token and signs in an existing linked account", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    const user = {
      _id: "existing-user-id",
      googleId: verifiedGooglePayload.sub,
      email: verifiedGooglePayload.email,
      name: "Existing Student",
      username: "existingstudent",
      authProviders: ["google"],
      termsAcceptances: [{ version: "1.0.0", acceptedAt: new Date() }],
      save: async () => assert.fail("An already-linked account should not be changed."),
    };
    mockUserLookup(context, (query) => query.googleId ? user : null);

    const response = responseStub();
    await googleAuth({ body: { credential: "signed-google-id-token" } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.user.id, user._id);
    assert.equal(response.body.user.termsAcceptances.length, 1);
    assert.equal(response.body.user.requiredTermsVersion, "1.0.0");
    assert.ok(response.body.token);
  });
});

test("Google sign-in safely links an existing password account with the same verified email", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    const user = {
      _id: "password-user-id",
      email: verifiedGooglePayload.email,
      password: "already-hashed",
      authProviders: ["password"],
      save: async function save() { this.saved = true; },
    };
    mockUserLookup(context, (query) => query.googleId ? null : user);

    const response = responseStub();
    await googleAuth({ body: { credential: "signed-google-id-token" } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(user.googleId, verifiedGooglePayload.sub);
    assert.deepEqual(user.authProviders, ["password", "google"]);
    assert.equal(user.emailVerified, true);
    assert.equal(user.saved, true);
  });
});

test("Google sign-in requires university onboarding only for new accounts", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    mockUserLookup(context, () => null);
    const create = context.mock.method(User, "create", async () => {
      assert.fail("An account must not be created before institution selection.");
    });

    const response = responseStub();
    await googleAuth({ body: { credential: "signed-google-id-token" } }, response);

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.code, "GOOGLE_ONBOARDING_REQUIRED");
    assert.equal(response.body.onboarding.email, verifiedGooglePayload.email);
    assert.equal(create.mock.callCount(), 0);
  });
});

test("Google sign-up saves the resolved institution and campus IDs", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    mockUserLookup(context, () => null);
    context.mock.method(User, "exists", async () => null);
    const createdCampus = { _id: "saved-main-campus-id", name: "Main Campus", active: true };
    const createdInstitution = {
      _id: "saved-institution-id",
      active: true,
      campuses: [createdCampus],
    };
    createdInstitution.campuses.id = () => createdCampus;
    context.mock.method(Institution, "find", () => ({
      limit: async () => [],
    }));
    context.mock.method(Institution, "findOneAndUpdate", async () => createdInstitution);
    context.mock.method(Institution, "findById", async () => ({
      _id: createdInstitution._id,
      name: "Ritman University",
      shortName: "Ritman",
      campuses: createdInstitution.campuses,
    }));
    const create = context.mock.method(User, "create", async (values) => ({
      ...values,
      _id: "new-google-user-id",
    }));

    const response = responseStub();
    await googleAuth({
      body: {
        credential: "signed-google-id-token",
        institution: "nuc:198",
        campus: "nuc-campus:198:main",
      },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(create.mock.calls[0].arguments[0].institution, "saved-institution-id");
    assert.equal(create.mock.calls[0].arguments[0].campus, "saved-main-campus-id");
    assert.equal(create.mock.calls[0].arguments[0].googleId, verifiedGooglePayload.sub);
    assert.equal(response.body.user.institution._id, "saved-institution-id");
    assert.equal(response.body.user.campus._id, "saved-main-campus-id");
  });
});

test("Google identity conflicts do not link a different account", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    const user = {
      _id: "existing-user-id",
      googleId: "different-google-subject",
      email: verifiedGooglePayload.email,
      save: async () => assert.fail("Conflicting accounts must not be modified."),
    };
    mockUserLookup(context, (query) => query.googleId ? null : user);

    const response = responseStub();
    await googleAuth({ body: { credential: "signed-google-id-token" } }, response);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /different Google account/);
  });
});

test("Google subject linked to another email account is rejected without merging", async (context) => {
  await withAuthEnvironment(async () => {
    mockGoogleVerification(context);
    const linkedUser = {
      _id: "google-linked-user",
      googleId: verifiedGooglePayload.sub,
      email: "other@example.test",
      save: async () => assert.fail("Conflicting accounts must not be modified."),
    };
    const emailUser = {
      _id: "email-owner-user",
      email: verifiedGooglePayload.email,
      save: async () => assert.fail("Conflicting accounts must not be modified."),
    };
    mockUserLookup(context, (query) => query.googleId ? linkedUser : emailUser);

    const response = responseStub();
    await googleAuth({ body: { credential: "signed-google-id-token" } }, response);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /different Campus Connect accounts/);
  });
});

test("Google auth rejects invalid credentials and reports missing server configuration", async (context) => {
  await withAuthEnvironment(async () => {
    context.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => {
      throw new Error("invalid credential");
    });
    const invalid = responseStub();
    await googleAuth({ body: { credential: "invalid-token" } }, invalid);
    assert.equal(invalid.statusCode, 401);

    delete process.env.GOOGLE_CLIENT_ID;
    const unconfigured = responseStub();
    await googleAuth({ body: { credential: "some-token" } }, unconfigured);
    assert.equal(unconfigured.statusCode, 503);
  });
});
