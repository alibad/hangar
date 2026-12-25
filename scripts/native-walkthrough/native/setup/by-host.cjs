// One build can hold several websites and choose the page by the address people
// open. Lay out the pages of one of them as plain files, so a tour can use it.
//
//   node setup/by-host.cjs <Vercel output folder> <host> <new folder>
const fs = require("fs"),
  path = require("path");
const [output, host, to] = process.argv.slice(2),
  site = path.join(output, "static"),
  { routes } = JSON.parse(fs.readFileSync(path.join(output, "config.json")));

fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(site, to, { recursive: true });
fs.rmSync(path.join(to, "pages"), { recursive: true, force: true });
const done = new Set();
for (const { src, dest, has } of routes) {
  if (!dest?.endsWith(".html") || (has && !has.some((h) => h.value === host))) continue;
  const address = src.match(/^\^(\/[\w/-]*?)(\/\?)?\$$/)?.[1];
  if (!address || done.has(address)) continue;
  done.add(address);
  const file = path.join(to, address === "/" ? "index.html" : address + ".html");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(path.join(site, dest), file);
}
console.log(host, done.size + " pages", to);
