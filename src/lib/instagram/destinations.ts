// Inspect only the public catalog destination. Never send a key, cookie or campaign tag.
export type LinkReport = { link: string; checked: string; issue?: string };
export async function inspectDestination(link: string, send: typeof fetch = fetch): Promise<LinkReport> {
  const report = { link, checked: new Date().toISOString() };
  const fail = (issue: string) => ({ ...report, issue });
  try {
    const original = new URL(link);
    let url = original;
    const signal = AbortSignal.timeout(11000);
    for (let count = 0; count < 5; count++) {
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        url.hostname.replace(/^www\./, "") !== original.hostname.replace(/^www\./, "")
      ) {
        return fail("The link redirects outside the product site.");
      }
      const response = await send(url, {
        redirect: "manual",
        cache: "no-store",
        signal,
        headers: { "User-Agent": "Hangar product link check/1.0" },
      });
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        if (/^\/(?:login|sign-?in|auth|sso-api)(?:\/|$)/i.test(url.pathname) || url.hostname === "vercel.com")
          return fail("Visitors are redirected to sign in.");
        continue;
      }
      if (!response.ok) return fail("The site returned HTTP " + response.status + ".");
      if (!response.headers.get("content-type")?.includes("text/html"))
        return fail("No public HTML page was returned.");
      return report;
    }
    return fail("The link redirects too many times.");
  } catch {
    return fail("The product site could not be reached.");
  }
}
