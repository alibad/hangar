import type { Account, Story } from "./store";

export function postiz(token: string, send: typeof fetch = fetch) {
  async function api(path: string, body?: FormData | object) {
    const multipart = body instanceof FormData;
    const r = await send("https://api.postiz.com/public/v1/" + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(body ? 90000 : 20000),
      headers: { Authorization: token, ...(body && !multipart ? { "Content-Type": "application/json" } : {}) },
      body: body ? (multipart ? body : JSON.stringify(body)) : undefined,
    });
    if (!r.ok) throw Error("Postiz request failed (" + r.status + ").");
    const data = await r.json();
    if (!data || data.error) throw Error("Unexpected Postiz response.");
    return data;
  }
  return {
    async accounts(): Promise<Account[]> {
      const data = await api("integrations");
      if (!Array.isArray(data)) throw Error("Missing integrations");
      return data.flatMap((x) =>
        x &&
        ["instagram", "instagram-standalone"].includes(x.identifier) &&
        x.disabled === false &&
        !x.reconnectSuggested &&
        typeof x.id === "string" &&
        x.id &&
        typeof (x.profile || x.name) === "string" &&
        (x.profile || x.name)
          ? [
              {
                id: x.id,
                kind: x.identifier,
                label: String(x.name || x.profile).slice(0, 100),
                profile: String(x.profile || x.name).slice(0, 100),
              },
            ]
          : [],
      );
    },
    async upload(bytes: Uint8Array) {
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array(bytes)], { type: "video/mp4" }), "reel.mp4");
      form.set("adjust", "false");
      const x = await api("upload", form);
      if (
        typeof x.id !== "string" ||
        !x.id ||
        typeof x.path !== "string" ||
        !x.path.startsWith("https://") ||
        (x.status && x.status !== "ready")
      )
        throw Error("Upload not ready");
      return { id: x.id, path: x.path };
    },
    async schedule(p: Story, a: Account, media: { id: string; path: string }) {
      const reply = await api("posts", {
        type: "schedule",
        date: p.when,
        shortLink: false,
        tags: [],
        posts: [
          {
            integration: { id: a.id },
            value: [{ content: p.caption, image: [media] }],
            settings: {
              __type: a.kind,
              post_type: "post",
              made_with_ai: true,
              is_trial_reel: false,
              collaborators: [],
            },
          },
        ],
      });
      const result = Array.isArray(reply) && reply.length === 1 ? reply[0] : null;
      if (!result || result.integration !== a.id || typeof result.postId !== "string" || !result.postId)
        throw Error("Receipt missing");
      return result.postId as string;
    },
    async status(p: Story): Promise<Story> {
      const time = Date.parse(p.when),
        params = new URLSearchParams({
          startDate: new Date(time - 86400000).toISOString(),
          endDate: new Date(time + 86400000).toISOString(),
        });
      const list = await api("posts?" + params);
      const items = Array.isArray(list.posts)
        ? list.posts.filter(
            (x: { id: string; integration?: { id: string }; publishDate: string; content: string }) =>
              x.integration?.id === p.approved?.account.id &&
              (p.remote ? x.id === p.remote : Date.parse(x.publishDate) === time && x.content === p.caption),
          )
        : [];
      const row = items.length === 1 ? items[0] : null,
        checked = new Date().toISOString();
      if (!row || typeof row.id !== "string" || !row.id)
        return { ...p, checked, note: "No unique receipt found. Check the Postiz calendar before taking action." };
      const next = { ...p, remote: row.id, checked, note: undefined } as Story;
      if (row.state === "PUBLISHED") {
        next.state = "Published";
        if (typeof row.releaseURL === "string" && /^https:\/\/(www\.)?instagram\.com\//i.test(row.releaseURL))
          next.url = row.releaseURL;
        try {
          const stats = await api("analytics/post/" + encodeURIComponent(row.id));
          if (!Array.isArray(stats)) throw Error();
          next.metrics = stats.flatMap((m) => {
            const last = Array.isArray(m?.data) ? m.data.at(-1) : null;
            return last &&
              typeof m.label === "string" &&
              typeof last.date === "string" &&
              /^\d+(\.\d+)?$/.test(String(last.total))
              ? [{ label: m.label.slice(0, 60), date: last.date.slice(0, 10), value: Number(last.total) }]
              : [];
          });
        } catch {
          next.note = "Insights unavailable. Any older measurements are dated.";
        }
      } else if (row.state === "QUEUE") next.state = "Scheduled";
      else if (row.state === "ERROR" || row.state === "FAILED") {
        next.state = "Failed";
        next.note = "Delivery failed. Inspect the provider before retrying.";
      } else {
        next.state = "Check Postiz";
        next.note = "Unexpected delivery status. Check the Postiz calendar.";
      }
      return next;
    },
  };
}
