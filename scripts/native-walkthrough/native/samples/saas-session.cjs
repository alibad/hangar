// A made-up reviewer in the local Auth emulator, with a sample workspace. The
// product checks the sign-in as it always does.
const id = require("crypto").randomUUID;

module.exports = async (base) => {
  const post = async (url, body, cookie = "") => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: new URL(base).origin, cookie },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error("The sample sign-in stopped at " + new URL(url).pathname);
    return r;
  };
  const made = await post(
    "http://127.0.0.1:9598/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-local",
    { email: `reviewer-${id().slice(0, 8)}@example.test`, password: id(), returnSecureToken: true },
  );
  const { idToken } = await made.json();
  const session = await post(base + "/api/lattice/session", { idToken });
  const cookie = session.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  await post(base + "/api/lattice/workspace", { name: "Beacon Studio" }, cookie);
  return cookie;
};
