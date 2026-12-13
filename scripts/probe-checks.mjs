// Only an explicit ACL denial is evidence. An unavailable endpoint, a quota
// error or a rejected signature must leave the experiment inconclusive.
export function sdkDenial(message, user, handle) {
  const firstLine = message.split("\n")[0].trim().toLowerCase();
  const reason = (
    user +
    " is not authorized to user decrypt handle " +
    handle +
    "!"
  ).toLowerCase();
  if (firstLine !== "user " + reason && firstLine !== "user address " + reason)
    throw Error(
      "Inconclusive: SDK did not confirm the stranger's handle denial",
    );
  return "User not authorized to decrypt this handle";
}

export function relayerDenial(attempt) {
  if (attempt.ok) throw Error("The relayer accepted player B's request");
  const label = attempt.label?.trim() ?? "";
  if (
    ![400, 403, 422].includes(attempt.status) ||
    !/^(?:HandleNotAllowed|UserNotAllowedToDecryptHandle|ACL[_ -]?Access[_ -]?Denied|User (?:is )?not (?:authorized|allowed) to (?:user )?decrypt (?:this )?handle)[.!]?$/i.test(
      label,
    )
  )
    throw Error(
      "Inconclusive: no explicit handle access denial (HTTP " +
        attempt.status +
        ")",
    );
  return label;
}

export function validOwnerReply(status, body) {
  const hex = (value) =>
    typeof value === "string" && /^(?:[a-f0-9]{2})+$/i.test(value);
  return (
    status === 200 &&
    Array.isArray(body?.response) &&
    body.response.length > 0 &&
    body.response.every((part) => hex(part?.payload) && hex(part?.signature))
  );
}
