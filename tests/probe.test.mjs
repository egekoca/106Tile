import { test } from "node:test";
import assert from "node:assert/strict";
import {
  relayerDenial,
  sdkDenial,
  validOwnerReply,
} from "../scripts/probe-checks.mjs";

test("only the SDK denial for the exact user and handle is evidence", () => {
  const user = "0x" + "aa".repeat(20);
  const handle = "0x" + "15".repeat(32);
  const message =
    "User " +
    user +
    " is not authorized to user decrypt handle " +
    handle +
    "!";
  sdkDenial(message + "\n\nVersion: SDK", user, handle);
  sdkDenial(message.replace("User ", "User address "), user, handle);
  for (const error of [
    "ACL RPC timeout",
    "persistAllowed failed",
    "not authorized",
    message.replace(user, "0x01"),
    message.replace(handle, "0x02"),
    message.replace("User", "dapp contract"),
  ])
    assert.throws(() => sdkDenial(error, user, handle), /Inconclusive/);
});
test("a successful owner control must carry re-encrypted material", () => {
  const valid = { response: [{ payload: "aa22", signature: "bc48" }] };
  assert.equal(validOwnerReply(200, valid), true);
  assert.equal(validOwnerReply(202, valid), false);
  for (const body of [
    null,
    {},
    { response: [] },
    { response: [{ payload: "aabb" }] },
    { response: [{ payload: "xyz", signature: "01" }] },
  ])
    assert.equal(validOwnerReply(200, body), false);
});
test("throttling, transport errors, invalid signatures and generic denials never pass", () => {
  const label = "HandleNotAllowed";
  assert.equal(relayerDenial({ status: 403, ok: false, label }), label);
  for (const status of [401, 404, 408, 429, 500, 503])
    assert.throws(
      () => relayerDenial({ status, ok: false, label }),
      /Inconclusive/,
    );
  for (const label of [
    "",
    "Unauthorized",
    "InvalidSignature",
    "API key denied",
    "ACL check failed",
    "Too many requests",
  ])
    assert.throws(
      () => relayerDenial({ status: 403, ok: false, label }),
      /Inconclusive/,
    );
  assert.throws(
    () => relayerDenial({ status: 200, ok: true }),
    /accepted player B/,
  );
});
