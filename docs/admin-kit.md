# The admin kit: one menu, one search, details behind every number

Every admin in the portfolio uses the same three pieces, so learning one teaches the rest. Hangar runs on them too.

| Piece | What it does |
| --- | --- |
| **Menu** | An icon rail for the areas and a list for the pages of one area. On a phone it becomes a bottom bar and a full menu. It folds, and remembers. |
| **Search** | Ctrl K or ⌘K, from anywhere. Finds pages, and whatever the app adds: people, products, reports. |
| **Details** | A panel that opens from any number, bar or row. What is inside opens too, one level deeper, and Back returns. |

**The rule: no dead numbers.** If a page shows a count, clicking it shows what was counted.

## Install it

The kit lives in [`kits/admin`](../kits/admin). Copy it into an app from this folder:

```
node kits/admin/install.mjs ../notes/src/components/admin-kit
node kits/admin/install.mjs ../notes/src/components/admin-kit --check
```

Change it here and install it again. Edits to an app's copy are lost. It needs React 18 or later and nothing else.

## Use it

```tsx
<DetailProvider>
  <AdminMenu areas={areas} active={page} onSelect={setPage} find={(q) => people.filter(…)} />
  <main className="adm-main">…</main>
</DetailProvider>
```

Inside, a number opens its details like this:

```tsx
const { open } = useDetails();
<button onClick={() => open({
  kicker: "People", title: "Signed up", value: people.length, sub: "in the last 30 days",
  body: <Section title="Newest"><Rows rows={people.map((p) => ({ key: p.id, label: p.name, onOpen: () => openPerson(p) }))} /></Section>,
})}>
```

- `Facts` puts a few numbers side by side, `Rows` lists things with an optional bar, `DayBars` draws one bar a day. Each takes `onOpen`.
- `leave(then)` closes the panel first and then goes somewhere, for example to a row on the page behind it.
- A menu item with `alert` and a `count` marks what needs someone. A plain `count` is only information.
- `<BarMenu areas={areas} active={page} />` is for an app that already has its own bar across the top: it adds the search to that bar, and on a phone a Menu button that lists every page.
- `window.dispatchEvent(new Event(SEARCH_EVENT))` opens the search from an app's own header.

## Colors

The kit takes its colors from the app. Set the `--adm-*` variables at the top of `admin-kit.css` where the app's own differ, for both light and dark.
