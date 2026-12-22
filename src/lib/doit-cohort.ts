export type Account = { id: string; joined: number; excluded: boolean };
export type TaskMark = { id: string; task: string; at: number; done: boolean };
const day = 86_400_000;

// Each completion establishes task existence even when its item was later
// deleted. A start is optional. No sequence is inferred from separate totals.
export function cohort(users: Account[], marks: TaskMark[], now: number) {
  const current = new Map(users.map(u => [u.id, u]));
  if (current.size !== users.length || users.some(u => !u.id || !Number.isFinite(u.joined) || u.joined > now))
    throw Error("Invalid account read");
  const first = new Map<string, { task: number; done: number }>();
  let unmatched = 0, invalid = 0;
  for (const mark of marks) {
    const user = current.get(mark.id);
    if (!user) { unmatched++; continue; }
    if (!mark.task || !Number.isFinite(mark.at) || mark.at < user.joined || mark.at > now) { invalid++; continue; }
    const row = first.get(mark.id) ?? { task: Infinity, done: Infinity };
    row.task = Math.min(row.task, mark.at);
    if (mark.done) row.done = Math.min(row.done, mark.at);
    first.set(mark.id, row);
  }
  function summarize(group: Account[], days = Infinity) {
    let tasks = 0, done = 0;
    for (const user of group) {
      const row = first.get(user.id);
      const end = Math.min(now, user.joined + days * day);
      if (row && row.task <= end) tasks++;
      if (row && row.done <= end) done++;
    }
    return { accounts: group.length, tasks, done };
  }
  const included = users.filter(u => !u.excluded);
  const group = (list: Account[]) => ({
    history: summarize(list),
    week: summarize(list.filter(u => u.joined <= now - 7 * day), 7),
    recent: summarize(list.filter(u => u.joined >= now - 28 * day)),
    from: list.length ? new Date(Math.min(...list.map(u => u.joined))).toISOString().slice(0,10) : null,
  });
  return { all: group(users), filtered: group(included), unmatched, invalid };
}
