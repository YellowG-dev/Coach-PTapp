# Weekly review — a card on Today, a history in Progress

Written 2 Jan 2027 in chat, decided by John the same day (Track W in the
workplan). Status: **ready to run.** The database part is live already.

## Repos

The four clients: `Henna-PTapp`, `Joonatan-PTapp`, `Ville-PTapp`, `Juha-PTapp`.
**This takes the `app.jsx` lock.** `5.15.0-beta1` → **`5.16.0-beta1`**.
`Coach-PTapp` gets only the report: no code, no version change.

**The repos are public.** A review is a text about one person's training and body.
Code, tests, comments, screenshots and the report use invented texts only, such as
"A good week." and "Idea one". Never a real number, name, body part or date of a
real review.

## 0. Goal in one paragraph

Once a week a review is written to the database for one person. The app shows the
newest one as a card at the very top of Today. The client reads it there and clears
it with a button; from then on it is in Progress, with the earlier ones. There is
nothing to approve and nothing to choose in it. Everyone without reviews sees no
change at all.

## 1. The data (live, do not touch)

Table `weekly_reviews`: `user_id`, `week_start` (the Monday of the reviewed week),
`review` (jsonb), `created_at`, `cleared_at`; one row per person and week. A signed-in
person can read their own rows and change only `cleared_at`. The server refuses
everything else, and a coach cannot read a client's reviews.

```json
{ "v": 1,
  "summary": "One sentence about the week.",
  "good": ["Point.", "Point."],
  "stand": ["Point."],
  "last": "What happened with last week's ideas.",
  "ideas": [ { "title": "Idea one", "text": "The reason." } ],
  "pick": { "idea": 1, "why": "Why this one." } }
```

Only `summary` is always there. `pick.idea` counts from 1. All values are plain
text: draw them as text, never as HTML or markdown.

## 2. The logic (written and tested)

`briefs/data/weekly-review/weekly-review.mjs` with `weekly-review.cases.mjs` (12
cases). Copy the first to `src/core/weekly-review.js` in the four, byte-identical
(change nothing but the file name in the header, if anything). `readReviews`,
`cardReview`, `pastReviews` and `weekLabel` decide what is shown where; do not
decide it again in `app.jsx`.

- Today: only the newest, until it is cleared or two weeks past its own Monday.
- Progress: every other one. A review is always in exactly one of the two.

## 3. Reading and clearing (`wearables.js`, beside `loadFood`)

- `loadReviews(userId)`: `user_id, week_start, review, created_at, cleared_at`, own
  rows, newest `week_start` first, limit 60. Same form as `loadFood`: `null` on a
  failed read, so the caller keeps what it has; `[]` for everyone without rows.
- `clearReview(userId, week)`: sets `cleared_at` to now on that one row and asks for
  the row back. `true` only when exactly one row came back. A refused update gives no
  error and no row, so checking `error` alone is not enough.
- Load in `app.jsx` the way food is loaded: on sign-in, and when the app comes back
  to the front after ten minutes. Emptied on sign-out and when the user changes.
- Nothing is stored on the device, and nothing goes into the log, the overrides or
  the settings. Without a connection there is simply no card.

## 4. On screen (`app.jsx`, byte-identical in the four)

### 4.1 The card on Today
- **Place:** the first thing under the tabs on Today, above the skip-day row and the
  ring; only the "new programme" notice and the consent notices may stand above it.
- Only on the real today (`dayOffset === 0`), never in Train.
- **Closed:** title "Your week", the week label beside it, the summary, and if there is
  a pick: "If you only do one: {title}". Two buttons: **Read** and **Done**.
- **Open** (same place, no new screen): summary, then, each only when it has something:
  "What went well" (`good`), "Where you stand" (`stand`), "Last week's ideas" (`last`),
  "Ideas for this week" (`ideas`, numbered: title in bold, text after it), and last
  "If you only do one: {title}." followed by `why`. Buttons: **Close** and **Done**.
- It starts closed each time the app opens.
- **Done:** the button is busy while saving. On `true` the card goes away and the
  review is in Progress. On `false` the card stays and says "Could not save. Try again
  when you are online." No swipe.
- Style: the card of `BreakBanner` (same colours, radius, left line). Long texts wrap;
  nothing is cut. Buttons at least 44 px high, `aria-expanded` on Read/Close. Mark the
  card `data-week-review={week}`.

### 4.2 Progress
- A `Section` titled **"Weekly reviews"**, closed, under the Recovery card. Subtitle:
  the number of reviews. Not drawn when there are none.
- Inside, newest first: one row per review with the week label and the summary; a tap
  opens the same full text as on Today, without buttons. One component draws the full
  text in both places.
- It also shows when Progress is otherwise empty ("Nothing here yet").
- No undo of Done: the review is one tap away here.

## 5. Gates

1. New `test-weekly-review.mjs`, byte-identical in the four, added to `CLAUDE.md`:
   - the 12 cases;
   - on the real app, in the browser style of `test-food.mjs` with a fake server:
     a person with no rows sees exactly the same Today and Progress as on `main`;
     the card is first on Today and has every part; not on yesterday, tomorrow or in
     Train; Done sends one update, for that user, that week and `cleared_at` only,
     and the review moves to Progress; an update that gives back no row keeps the
     card and shows the message; only the newest is a card with two uncleared rows;
     a failed second read keeps the card; signing out removes card and history;
     a review with only a summary, and one with wrong kinds, draw without an error;
     a text with `<b>` and `<script>` shows as those characters;
     the log, overrides and settings are never written by any of this.
2. Every `test-*.mjs` and `verify-*.mjs` in each repo, then the build. Browser gates
   one repo at a time.
3. Report `briefs/reports/weekly-review-report.md` with the gate lines, the hashes of
   every shared file, and screenshots at 390 px: closed, open, Progress. Invented texts.

## 6. Order of deployment

Chat reviews. John merges **Henna → Joonatan → Ville → Juha**, then this report in
Coach. Only one person has reviews, so nobody else notices anything.

## 7. Stop rules (beyond the README)

- Any visible difference for a person without rows → stop and report.
- Any need to change the table, or to write anywhere but `cleared_at` → stop and report.

## 8. Out of scope

Buttons on the ideas, reminders, notifications, reviews in Coach, reviews for other
clients, offline copies, and writing the review itself (a scheduled run does that).
