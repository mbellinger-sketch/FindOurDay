# Tester feedback (Dec 25, 2026)

Ten testers with different backgrounds used the app on a test server (simulated Google backend, emulated iPhone and Android phones) and listed what they'd improve. This page sums up what each one asked for and what changed in response.

## What each tester wanted

| Tester | Background | Top asks |
|---|---|---|
| Renee | Busy parent, quick 30-second visits | Host locks in the date + Add to calendar; quick fills that respect times (evenings only); only the host can edit; clearer "waiting on" wording; nudge people who haven't answered; toasts covering the header |
| Walter | 74, large text, first-time user | Bigger day buttons (were 31 px); a clear "Saved" confirmation; plain-words legend; tap the best day to answer it; "Is this you?" when a name looks like an existing one; Done button cut off at large text |
| Jaylen | College student, 25–30 person group | Heat colors that actually show the difference; a "haven't answered" list with a nudge; separate "skipped this day" from "never answered"; host can remove flakes; top 10 dates |
| Sofia | The host | Lock in the final day; Add to calendar + announce; host-only editing; nudges; better share message and link preview; warn before an edit hides answers |
| Marisol | ER nurse, rotating shifts | Calendar answers marked as guesses; "days with nothing on my calendar" setting; night shifts block the next morning; faster marking of many days; "updated 2h ago" and a re-check button; calendar errors shown where you can see them |
| Dev | Blind, VoiceOver user | Closed sheets were still readable and focusable; focus lost after every tap; noisy labels; no announcements; low contrast on small grey text and buttons |
| Lucía | Spanish phone in Madrid | Say whose time zone the slots use; Monday-first weeks; local time formats; show the full date range when creating |
| Priya | Privacy and security | Anyone could edit anyone's answers, remove the host, or rename the event; guessable event links; event could be flooded; any URL fetched as a calendar; lookalike names |
| Noor | Mobile product designer | Calendar badges too crowded; heat steps too close together; double ring on the selected day; empty state; hidden toast peeking out; page wider than the screen; more delight |
| Tomás | QA engineer | Unsaved taps could be saved under another person's name after switching; endless retry loop after removing yourself; removed time slots turned answers into "can't"; taps lost on quick reload; name sheet reopening |

## What changed

**Safety (no logins needed)**
- Each phone gets a private key when it joins. Only that phone, or the host, can change or remove that person's answers. Picking a name that's in use on another phone shows 🔒 and explains what to do.
- The phone that creates an event is the host. Only the host can edit the event, lock in the day, or remove people.
- "Use on another phone" in Settings copies a personal link, so you can answer (or host) from a second device.
- Event links are much harder to guess, answers outside the event's dates are ignored, names are cleaned of invisible characters, links to local or private addresses aren't fetched as calendars, and there are rate limits on changes and new events.

**Hosting**
- 🔒 Lock in this day (from the best-time card or any day's details). Everyone then sees "It's on!", with Add to calendar (Apple/Outlook file or Google Calendar) and Share the news. Friends get a 🎉 when it happens.
- "Nudge them" sends a ready-made message naming everyone who hasn't answered.
- The host can remove people. Editing warns first if it would hide anyone's answers.
- Better share message ("Sofia invited you to 🌮 Taco night · Dec 26–Jan 22…") and a link-preview image iMessage can always load.

**Picking days**
- "When I tap a day": choose Free all day, Morning, Afternoon, Evening, Can't or Clear, then tap days without opening the picker each time.
- Quick fills (Weekends, Mon–Thu, Fri & Sat, Every day) use that choice, skip days you already answered, and can be undone.
- Tap the best day to answer it. Clear "✓ Saved" status and a confirmation after Done.
- Calendar answers are marked 📅, and the picker says "Filled in from your calendar". New settings: what empty calendar days mean, and "Check my calendar now". Overnight shifts block the next morning. Each person shows "updated 2h ago".
- "Is this you?" when a new name looks like an existing one (Walter / Grandpa Walter).

**Reading the results**
- Counts only include people who've answered, so joining without answering no longer drags everyone's numbers down.
- Heat colors scale to the best day in 4 clear steps, with the number of free people on each day. Your own times show as caramel bars; the letter badges are gone.
- Day details separate "Can't make it", "Didn't answer this day" and "Hasn't answered yet". The best card says "Haven't answered for this day" (and "you"), shows "All day" when every time ties, and has "See top 10 dates".

**Accessibility, phones and languages**
- Day buttons are 44 px or larger; sheets keep Done visible at large text sizes.
- Closed sheets are hidden from screen readers; focus moves into and back out of sheets and stays put after each tap; decorative icons are hidden; toggles announce their state; best-time changes are announced; text and buttons meet contrast guidelines.
- Weeks start on Monday where that's normal, times follow the phone's format, and when the phone is in another time zone the picker shows "Times are Chicago time" with the local equivalent.

**Reliability**
- Unsaved taps stay tied to the person who made them, survive a reload or closing the app, and are sent as soon as you're back online (with an offline banner).
- Only connection problems are retried; if the server refuses something, you see why once.
- Answers for a time slot the host removed count as "please answer again", not "can't".
- If someone removes you, your phone notices.

## Not done yet (ideas for later)

- Spanish (and other) translations of the app text. Dates already follow the phone's language.
- Ranking 2–3 day stretches for trips.
- Dragging across days to mark them.
- A link preview that shows each event's own name (needs a small server page per event).
