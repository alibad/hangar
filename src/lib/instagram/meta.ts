// One client per approved draft. The worker owns durable attempt records across runs.
// https://developers.facebook.com/documentation/instagram-platform/content-publishing
type MetaSettings = {
  HANGAR_META_INSTAGRAM_ACCOUNTS?: string;
  HANGAR_META_GRAPH_VERSION?: string;
};

type ContainerStatus = "ready" | "pending" | "published" | "failed";

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9][0-9]{0,29}$/.test(value);
}

function accountFor(handle: string, raw?: string) {
  if (!raw || !/^[a-z0-9._]{1,30}$/.test(handle)) return;
  let settings;
  try {
    settings = JSON.parse(raw);
  } catch {
    // JSON parse diagnostics may contain part of a Page token.
    throw Error("Invalid Meta account configuration.");
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw Error("Expected a Meta account map keyed by Instagram handle.");
  }
  const matches = Object.keys(settings).filter((name) => name.toLowerCase() === handle);
  if (!matches.length) return;
  if (matches.length !== 1) throw Error("Ambiguous Instagram account configuration.");
  const { pageId, instagramId, pageAccessToken } = settings[matches[0]] ?? {};
  if (
    !isId(pageId) ||
    !isId(instagramId) ||
    typeof pageAccessToken !== "string" ||
    !/^[!-~]+$/.test(pageAccessToken)
  ) {
    throw Error("Missing or invalid Meta Page ID, Instagram ID or Page access token.");
  }
  return { pageId, instagramId, pageAccessToken };
}

export function metaFor(
  handle: string,
  send: typeof fetch = fetch,
  env: MetaSettings = {
    HANGAR_META_INSTAGRAM_ACCOUNTS: process.env.HANGAR_META_INSTAGRAM_ACCOUNTS,
    HANGAR_META_GRAPH_VERSION: process.env.HANGAR_META_GRAPH_VERSION,
  },
) {
  const username = handle.toLowerCase();
  const account = accountFor(username, env.HANGAR_META_INSTAGRAM_ACCOUNTS);
  if (!account) return;
  const { pageId, instagramId, pageAccessToken } = account;
  const version = env.HANGAR_META_GRAPH_VERSION ?? "v27.0";
  if (!/^v[1-9][0-9]*\.0$/.test(version)) throw Error("Invalid Meta Graph API version.");
  const graph = "https://graph.facebook.com/" + version + "/";
  const uploads = "https://rupload.facebook.com/ig-api-upload/" + version + "/";

  async function request(url: string, body?: URLSearchParams | Uint8Array) {
    const file = body instanceof Uint8Array;
    let response;
    try {
      response = await send(url, {
        method: body ? "POST" : "GET",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(file ? 120000 : 20000),
        headers: file
          ? {
              Authorization: "OAuth " + pageAccessToken,
              offset: "0",
              file_size: String(body.byteLength),
              "Content-Type": "application/octet-stream",
            }
          : { Authorization: "Bearer " + pageAccessToken },
        body: file ? new Uint8Array(body) : body,
      });
    } catch {
      throw Error("Meta did not confirm the request. Check its status before retrying.");
    }
    if (!response.ok) throw Error("Meta request failed (HTTP " + response.status + ").");
    const result = await response.json().catch(() => null);
    if (!result || typeof result !== "object" || result.error || result.debug_info) {
      throw Error("Meta returned an invalid or failed response.");
    }
    return result;
  }

  async function verify() {
    const query = new URLSearchParams({ fields: "id,instagram_business_account{id,username}" });
    const page = await request(graph + "me?" + query);
    const linked = page.instagram_business_account;
    if (
      page.id !== pageId ||
      linked?.id !== instagramId ||
      typeof linked.username !== "string" ||
      linked.username.toLowerCase() !== username
    ) {
      throw Error("The Meta Page and linked Instagram profile do not match this destination.");
    }
  }

  let createAttempted = false;
  let uploadTarget: string | undefined;
  let readyContainer: string | undefined;
  let publishAttempted = false;
  return {
    verify,
    async create(caption: string) {
      if (typeof caption !== "string" || !caption.trim() || caption.length > 2200 || caption.includes("\0")) {
        throw Error("Invalid Instagram caption.");
      }
      if (createAttempted) throw Error("A container was already requested for this draft.");
      createAttempted = true;
      await verify();
      const form = new URLSearchParams({
        media_type: "REELS",
        upload_type: "resumable",
        share_to_feed: "false",
        is_ai_generated: "true",
        caption,
      });
      const { id, uri } = await request(graph + instagramId + "/media", form);
      if (!isId(id) || uri !== uploads + id) throw Error("Invalid Meta Reel upload destination.");
      uploadTarget = uri;
      return { id, uploadUrl: uri as string };
    },
    async upload(uploadUrl: string, bytes: Uint8Array) {
      if (!uploadTarget || uploadUrl !== uploadTarget) throw Error("Unknown or already used Meta upload.");
      if (!(bytes instanceof Uint8Array) || !bytes.length) throw Error("Missing Reel file.");
      uploadTarget = undefined;
      const result = await request(uploadUrl, bytes);
      if (result.success !== true) throw Error("Meta did not confirm the Reel upload.");
    },
    async status(id: string): Promise<ContainerStatus> {
      if (!isId(id)) throw Error("Invalid Instagram container ID.");
      readyContainer = undefined;
      const container = await request(graph + id + "?fields=id,status_code");
      if (container.id !== id) throw Error("Meta returned a different container.");
      switch (container.status_code) {
        case "IN_PROGRESS":
          return "pending";
        case "FINISHED":
          readyContainer = id;
          return "ready";
        case "PUBLISHED":
          return "published";
        case "ERROR":
        case "EXPIRED":
          return "failed";
        default:
          throw Error("Unknown Instagram container status.");
      }
    },
    async publish(id: string): Promise<string> {
      if (!isId(id)) throw Error("Invalid Instagram container ID.");
      if (publishAttempted) throw Error("Publication was already requested for this draft.");
      if (readyContainer !== id) throw Error("Verify that this Instagram container is ready first.");
      publishAttempted = true;
      await verify();
      const form = new URLSearchParams({ creation_id: id });
      const media = await request(graph + instagramId + "/media_publish", form);
      if (!isId(media.id)) throw Error("Missing Instagram publication receipt.");
      return media.id;
    },
    async permalink(mediaId: string): Promise<string> {
      if (!isId(mediaId)) throw Error("Invalid Instagram media ID.");
      const media = await request(graph + mediaId + "?fields=id,media_product_type,owner,username,permalink");
      if (
        media.id !== mediaId ||
        media.media_product_type !== "REELS" ||
        media.owner?.id !== instagramId ||
        typeof media.username !== "string" ||
        media.username.toLowerCase() !== username ||
        typeof media.permalink !== "string"
      ) {
        throw Error("The published Reel does not match the expected Instagram profile.");
      }
      const match =
        /^https:\/\/(?:www\.)?instagram\.com\/(?:([\w.]+)\/)?(?:reel|p)\/([A-Za-z0-9_-]+)\/?$/.exec(
          media.permalink,
        );
      if (!match || (match[1] && match[1].toLowerCase() !== username))
        throw Error("Invalid Instagram Reel link.");
      return "https://www.instagram.com/reel/" + match[2] + "/";
    },
  };
}
