import { render } from "./instagram-render.mjs";
import { writeIdeas } from "./instagram-writer.mjs";
import { readFile } from "node:fs/promises";
const request = JSON.parse(await readFile(process.argv[2], "utf8"));
if (request.mode === "write") {
  const ideas = await writeIdeas(request.name, request.bio, request.previous, request.count);
  if (!ideas.length) throw Error("The writer returned no new ideas.");
  process.stdout.write(JSON.stringify(ideas));
} else if (request.mode === "render") await render(request, process.argv[3]);
else throw Error("Unknown job");
