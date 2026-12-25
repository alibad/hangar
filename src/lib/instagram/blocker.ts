import type { Brand, ReviewProduct } from "./store";

/** Why nothing can be posted for an app yet. Empty when an approval can go out. Safe to use in the browser. */
export function publishingBlock(product: ReviewProduct, brand: Brand, issue?: string) {
  if (product.hold) return product.hold;
  if (issue) return issue;
  if (brand.paused) return "Publishing is paused for this app.";
  if (!product.handle) return "An owner-confirmed Instagram account is needed to publish.";
  if (product.handle !== brand.handle)
    return "The Instagram account has changed. Verify this profile before publishing.";
  if (product.delivery !== "api" && product.delivery !== "browser") {
    return product.ownerConfirmed
      ? "Owner confirmed · Meta publishing access pending."
      : "Instagram publishing access still needs verification.";
  }
  return "";
}
