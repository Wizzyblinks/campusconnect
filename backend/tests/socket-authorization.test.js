import assert from "node:assert/strict";
import test from "node:test";
import { getSocketAuthorizationError } from "../src/services/socketAuthorization.js";

const validUser = {
  tokenVersion: 3,
  emailVerified: true,
  isRestricted: false,
};

test("Socket.IO authorization rejects expired sessions, revoked sessions, and invalid user state", () => {
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 999,
    currentTime: 1000,
    currentUser: validUser,
    tokenVersion: 3,
  }), "Authentication token expired");
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: undefined,
    currentTime: 1000,
    currentUser: validUser,
    tokenVersion: 3,
  }), "Authentication token expired");
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 2000,
    currentTime: 1000,
    currentUser: { ...validUser, tokenVersion: 4 },
    tokenVersion: 3,
  }), "Socket authorization is no longer valid");
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 2000,
    currentTime: 1000,
    currentUser: { ...validUser, isRestricted: true },
    tokenVersion: 3,
  }), "Socket authorization is no longer valid");
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 2000,
    currentTime: 1000,
    currentUser: { ...validUser, emailVerified: false },
    tokenVersion: 3,
  }), "Socket authorization is no longer valid");
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 2000,
    currentTime: 1000,
    currentUser: null,
    tokenVersion: 3,
  }), "Socket authorization is no longer valid");
});

test("Socket.IO accepts a valid session without checking Terms acceptance", () => {
  assert.equal(getSocketAuthorizationError({
    tokenExpiresAt: 2000,
    currentTime: 1000,
    currentUser: validUser,
    tokenVersion: 3,
  }), null);
});
