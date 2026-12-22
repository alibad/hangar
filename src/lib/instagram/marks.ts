/** The profile picture the owner keeps for an app. It needs no network, so it is every view's first choice. */
export const brandMark = (marks: Record<string, string>, id: string) =>
  Object.hasOwn(marks, id) ? "/api/products/instagram/marks/" + encodeURIComponent(marks[id]) : undefined;
