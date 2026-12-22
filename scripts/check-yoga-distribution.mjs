const surfaces = [
  { name: "Class library", url: "https://yogaquest.app/classes", title: /Yoga classes for teachers/i },
  { name: "Web Studio", url: "https://studio.yogaquest.app/", title: /Yoga Quest/i },
  { name: "App Store (Qatar)", url: "https://apps.apple.com/qa/app/yoga-quest/id6801990063", title: /Yoga Quest.*App Store/i },
  { name: "Google Play (Qatar)", url: "https://play.google.com/store/apps/details?id=com.humanquest.yogaquest&hl=en&gl=QA", title: /Yoga Quest.*Google Play/i },
];

const results = await Promise.allSettled(surfaces.map(async ({ url, title }) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} at ${response.url}`);

  const html = await response.text();
  const pageTitle = html.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1].trim();
  if (!pageTitle || !title.test(pageTitle)) {
    throw new Error(`Unexpected page title at ${response.url}: ${pageTitle || "missing"}`);
  }
  return `${response.status} ${response.url}`;
}));

for (const [index, result] of results.entries()) {
  const { name } = surfaces[index];
  if (result.status === "fulfilled") {
    console.log(`PASS  ${name}  ${result.value}`);
  } else {
    console.error(`FAIL  ${name}  ${result.reason.message}`);
    process.exitCode = 1;
  }
}
