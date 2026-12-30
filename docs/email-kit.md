# The email kit: one design for every email an app sends

An app says what happened. The kit makes the subject, the HTML and the plain text. No app writes email HTML of its own.

| Every email has | Why |
| --- | --- |
| The app's icon and name | You know who wrote before reading. |
| A title that says what happened | "This battle's map is no longer in this browser", not "Event log". |
| One button | The next thing to do. |
| Small details at the end | Ids and versions are there when digging, and out of the way when not. |
| A line saying why it came | And where to stop it, when it isn't about something the person just did. |

It follows the reader's light or dark setting, fits a phone, keeps text readable on any brand colour, and still works with pictures off.

## Install it

The kit lives in [`kits/email`](../kits/email). Copy it into an app from this folder:

```
node kits/email/install.mjs ../notes/src/lib/email
node kits/email/install.mjs ../notes/functions --js
node kits/email/install.mjs ../notes/src/lib/email --check
```

`--js` is for code without a TypeScript build. Change the kit here and install it again; edits to an app's copy are lost. It needs no packages.

## Use it

Each app keeps one brand, next to its copy of the kit:

```ts
export const BRAND: Brand = { name: "Notes", color: "#3366cc", logo: "https://notes.example/icon-192.png", site: "https://notes.example" };
```

Then every email is a description:

```ts
const { subject, html, text } = renderEmail(BRAND, {
  subject: "Sam shared a note with you",
  preview: "Trip plan, 12 lines",
  kind: "Shared note",
  title: "Sam shared “Trip plan”",
  blocks: [{ type: "quote", text: "Can you check the dates?", from: "Sam" }],
  action: { label: "Open the note", url: "https://notes.example/n/1" },
  why: "You got this because Sam shared a note with your address.",
});
```

- `kind` with a `tone` (`good`, `warn`, `bad`) is the small label at the top right. Use `bad` only when something is broken.
- Blocks: `text`, `quote` (a person's own words), `facts`, `list`, `steps`, `stats` (big numbers), `bars`, `days` (one bar a day), `note`, `code`, `image`.
- Pass words as they are. The kit escapes everything; `**bold**` works in `text`, `lead`, `note` and the small text of items.
- `renderEmail(brand, email, max)` keeps HTML and text under `max` characters (32,000 unless given) by shortening words, never by cutting the layout.

## Writing the words

- The subject and the title say what happened. The preview adds something the subject doesn't say.
- One button. Anything else goes in `links`.
- If the person has to do something, use `steps`.
- Put in `details` whatever is only useful for looking something up.

## Who gets which email

- Email for the people who use an app (welcome, receipt, invitation, reminder) goes to them.
- Email about the app (sign-ups, feedback, errors, reports) goes to the app's Google Group, never to one person's address.
- Hangar keeps each app's group under Products, Emails (`/?products=emails#products`), in `var/google-groups.json` on the computer it runs on. That file is a register: changing it does not change where an app sends, the app's own code or settings do that.

## Emails every app sends

`feedbackEmail`, `issueClosedEmail` and `activityEmail` (for the team group) and `feedbackDoneEmail` (for the person who wrote) are in the kit already. Give them the brand and the facts; `facts([...])` drops rows without a value.
