import type { Brand } from "./store";
type Pilot = { name: string; items: string[][] };
export function week(b: Brand, source: string[], challenges: string[], pilots: Pilot[]) {
  const pilot = pilots.find((x) => x.name === b.name);
  if (pilot) return pilot.items;
  const [, , , hook, tip] = source;
  if (!hook || !tip) return [];
  const rows = [[hook, "Animated lesson", tip, tip + " Try it with " + b.name + "."]];
  for (const [i, challenge] of challenges.entries()) {
    const split = challenge.match(/^(.+?[.!?])\s+(.+)$/);
    const lead = split?.[1] ?? challenge,
      payoff = split?.[2] ?? "What changes when you try it yourself?";
    rows.push([
      lead,
      ["Walkthrough", "3D concept", "Demonstration", "Quick tip", "Voice note", "Weekly challenge"][i],
      [
        "Record the first action and its result with sample data.",
        "Build a simple visual comparison. Show one variable changing.",
        "Show the starting point and hold on the result.",
        "Demonstrate the detail someone could miss.",
        "Explain the decision in your own words over a close-up.",
        "Invite the viewer to try the exercise and compare outcomes.",
      ][i] +
        " " +
        challenge,
      lead +
        " " +
        payoff +
        " " +
        [
          "Try it in ",
          "Explore it with ",
          "Give it a go with ",
          "Take a closer look in ",
          "Try it with ",
          "Your turn with ",
        ][i] +
        b.name +
        ".",
    ]);
  }
  return rows;
}
