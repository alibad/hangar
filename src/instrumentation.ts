/**
 * Runs once when the console's server starts. The Video Forge is a loop, not a
 * request handler: without this it would only start ticking the first time
 * someone opened its page, and a console restarted mid-window would not start
 * vllm-small again until then.
 *
 * The import must sit INSIDE the runtime check, in this exact shape: Next
 * replaces NEXT_RUNTIME at build time and drops the branch from the edge
 * bundle. An early `return` instead left DuckDB in the edge compile and broke
 * every page.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/forge/forge");
    // If the owner let their other computers in over Tailscale, that door opens again with the console, not only
    // when someone next looks at Machines, and it is checked again every few seconds: after a restart Tailscale
    // usually connects after the console has started. It must never stop the console from starting.
    if (process.env.NEXT_PUBLIC_HANGAR_RUNTIME !== "hosted" && !process.env.VERCEL) {
      await import("./lib/tailnet").then(tailnet => tailnet.keepGate()).catch(() => { /* Machines shows why. */ });
      // App tours that live on a paired computer open here at the same local addresses as there.
      await import("./lib/tours").then(tours => tours.keepTours()).catch(() => { /* Products shows why. */ });
    }
    await import("./lib/mobile-relay").then(relay => relay.ensureRelay()).catch(() => {});
  }
}
