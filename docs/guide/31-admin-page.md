# The admin page: shared limits, alerts, Pause all AI and the advocate note

This page is for the person who runs Arzi for the office. It is not for the advocate. The admin page is in English only and stays in English even when an advocate's Arzi is set to Hindi. Sign in with the office account to open the page headed "Arzi Admin". The top bar has three buttons: "Refresh", "Audit" and "Sign out".

## The three shared limits

Three limits count for all advocates together. Each has its own card on the page.

- "Drafting" is what drafting may cost in the month, in dollars.
- "Indian Kanoon" is what Indian Kanoon lookups may cost in the month, in dollars.
- "Dictation" is how long all advocates together may dictate in a day, in minutes.

## Changing a shared limit

1. On the card, press "Change limit".
2. Read the heading of the form. It is "Drafting limit for everyone together, per month", "Indian Kanoon limit for everyone together, per month" or "Dictation limit for everyone together, per day".
3. The facts line gives the value now, the "Default:", the "Used so far:", the "Lowest allowed:" and the "Highest allowed:".
4. A line under it says where the value comes from. It says "Set here on the admin page." when someone has set the value here. Otherwise it says "This is the default.".
5. Type the value in the field. The field is "New limit in dollars" for Drafting and for Indian Kanoon. It is "New limit in minutes" for Dictation.
6. For dollars, type digits with at most two decimals.
7. For minutes, type whole minutes only. Anything else shows "Enter whole minutes.".
8. Press "Change limit". A box asks you to confirm the change, from the old value to the new one.
9. Press "Change limit" in the box to go ahead, or "Cancel" to stop.
10. When it is done the form says "Limit changed.". Press "Close".

## The lowest and the highest

A value below the lowest allowed or above the highest allowed is not taken. Beside the field the form says "That is less than what is already used" and ends "Choose at least that.". For a value above the highest it says "That is above the highest allowed" and ends "The highest is a server setting.".

The lowest allowed is what has already been used in the period. The limit can never be set below the use already counted.

The highest allowed is fixed in the office's settings on the server. This form cannot raise it. Raise the setting there first if a higher figure is needed.

## Above your own Indian Kanoon limit

A value for Indian Kanoon above the office's own monthly limit shows a warning. It says that this is above your own limit, and then "Indian Kanoon will charge you more than you planned.".

A box under the warning must be ticked before "Change limit" works.

If each advocate's own allowance for Indian Kanoon is 0, the form says "Each advocate's own Indian Kanoon limit is 0, so lookups stay off.".

The Drafting form carries a note of its own about the AI provider's console. It says "The usage limit in your AI provider's own console must be at least this high too, or drafting stops there first.".

## Back to the default

1. Press "Back to the default".
2. The box asks whether to set the limit back to the default, and shows the default value.
3. Press "Change limit" in the box to go ahead, or "Cancel" to stop.
4. The form then says "This is the default.".

## When a limit starts again

Drafting and Indian Kanoon count a month. The month is counted on the UTC clock. It starts again at half past five in the morning on the first day, India time.

Dictation counts a day. The form says "It starts again every day at 05:30 IST (midnight UTC).". The Dictation card says "per day, starts again at 5:30 AM IST".

A new value applies to the period that is running now. The use already counted still counts against it.

## The alert lines

The page shows a line for each service that has reached 50, 75, 90 or 100 percent of its shared limit. The line sits above the cards, on the overview only. One line for each service, at the highest step it has reached.

Below 50 percent there is no line. The percent is rounded down, so 89.9 percent reads as 89 percent and not as 90 percent.

For Drafting and Indian Kanoon the line names the service, the percent, and then the words "of this month's limit", followed by the amount used and the amount allowed. For example, the line starts "Drafting has used 76% of this month's limit".

At 100 percent or more the line says "has reached this month's limit", followed by the two amounts.

For Dictation the line says "of today's limit" and gives the minutes. At 100 percent or more it says "has reached today's limit".

An alert does not stop any work. It only tells you the share is high. A service that has reached its limit refuses further work until you raise the limit or the period starts again.

## Pause all AI and Resume as before

Under the cards there is one button that pauses all three services together.

1. Press "Pause all AI".
2. A box asks "Pause drafting, Indian Kanoon and dictation for everyone now?".
3. Press "Yes, pause all AI" to go ahead, or "Cancel" to stop.
4. All three services are paused together in one step. Every advocate is refused on Drafting, Indian Kanoon and Dictation while they are paused.
5. The button now reads "Resume as before". Press it.
6. The box asks "Put the three switches back as they were before the pause?".
7. Press "Yes, resume as before" to go ahead, or "Cancel" to stop.

Resume puts each service back to the state it was in before the pause. A service that was running runs again. A service that was already paused stays paused.

The page keeps the state from before the pause only until you use a single switch. If you pause or resume one service with its own switch, the page forgets the earlier state. The button then reads "Pause all AI" again.

If all three services were paused one by one, there is no button. The page says "All three are paused. Use the three switches to turn them on again."

If the remembered state has gone by the time Resume is sent, nothing is changed. The page says there is nothing to put back and asks you to use the three switches one by one.

If the answer was lost or the relay could not finish the change, the page shows "Retry". Retry sends the same request again. The change is not applied twice. After a plain refusal the page shows the reason and no Retry, unless it asks you to wait a little first. After Refresh a change is made afresh.

The action log records "paused all AI" and "put the switches back as before the pause".

## A note about each advocate

A note is one short line about the advocate's court or chamber. Never put a client's name or case details in it.

1. In the list of advocates, press the advocate's email to open the side panel.
2. Find the section "Advocate note".
3. Type the note in the field "Note".
4. The hint below the field reads "Court or chamber only, for example" and then "Do not enter client names or case details.".
5. The note must be plain text on one line, with no link. It may be up to 120 characters. A counter beside the field shows how many you have typed.
6. Press "Save note". The page says "Note saved.".
7. To delete the note, press "Remove note". The page says "Note removed.".

If the text is not allowed, the page says "Plain text on one line, no links, at most 120 characters." and sends nothing.

The note shows under the advocate's email in the list. The box labelled "Find by email or note" also finds an advocate by words in the note.

The note is for the admin page only. An advocate never sees it. The action log never shows the note's text. Its row says "changed the note of" and then gives the email.

A failed save keeps your text in the field and shows the reason.

## Reference papers switch

The reference papers feature is behind a build switch that is off by default. Without it the advocate sees nothing of reference papers. Where the app is built with the switch on, the side panel for an advocate has a part headed "Reference papers". It sits above the part headed "This advocate's own limits". It says in words whether reference papers are on or off for this advocate: "Reference papers are on for this advocate." or "Reference papers are off for this advocate.". The button reads "Turn on" while it is off and "Turn off" while it is on.

If the advocate has not signed in yet, the line "Unavailable: this advocate has not signed in yet." shows and the button can't be pressed. The setting belongs to the advocate's Google account, so it can't be turned on before the first sign-in.

A change asks to confirm first. Turning on asks "Turn on reference papers for" the advocate's email, with a question mark. Press "Yes, turn on" to go ahead, or "Cancel" to stop. Turning off asks the same question with "Turn off", then adds "Papers already stored stay as they are." Press "Yes, turn off" to go ahead, or "Cancel" to stop. Escape also closes the box.

On lets this advocate use reference papers. The reference papers screens are not switched on in the app today, so turning this on does not show them yet. Off keeps them out of the advocate's drafting, and drafting works as it did before the feature existed.

Turning off touches no draft. The papers already stored stay as they are, and every draft opens, is edited and is downloaded as before.

A change that fails keeps the switch in the state the relay last sent, and the reason shows under it. "Retry" appears only when the page can send the same change again.

Each change adds a row to the action log, "turned reference papers on for" or "turned reference papers off for", followed by the advocate's email. The row shows the admin and the time, as the other rows do.

## Drafting allowances

Each advocate can have a drafting allowance of their own. An allowance opens at the first draft. It ends when its dollars, its drafts or its days are used up, whichever comes first. If it is set to renew by itself, the next allowance starts in the same step. When the limits are on, an allowance that is not set to renew by itself waits for a renewal.

The office sets the defaults. The switch that enforces the limits is a server setting, and it is off by default.

### The allowance card

Open the side panel by pressing the advocate's email. The panel opens with "Monthly counters": the shared limits for the month, where the first line reads "Shared monthly drafts:" and gives the drafts used of the shared monthly drafts. It stands apart from the allowance card below, so the shared monthly drafts are not taken for the drafts of the advocate's own allowance. The card is headed "Drafting allowance".

Before the first draft the card says "The allowance starts with the first draft.". After that it gives the date it began ("Began"), the drafts used of the drafts allowed, the money spent of the money allowed, the day and the days allowed, and the days used.

When the allowance has ended, the card adds "Ended on" the date and why it ended: the dollar allowance is used up, the draft allowance is used up, or the days have passed.

Press "Renew" to start a new allowance with the values the advocate has now. A box asks to confirm the new allowance with the drafts, the dollars and the days, and says the current one ends now. While the box is open, the card's own "Renew" and "Renew with changes" buttons are off, so only one Renew can be pressed. Press "Renew" in the box to go ahead, or "Cancel" to stop.

Press "Renew with changes" to give the new allowance other values. The fields are "Dollars", "Drafts" and "Days". Tick "Keep these values for this advocate" to save them for later allowances too. Press "Renew with these values" to go ahead, or "Cancel" to stop. Without the tick, the new values apply to the new allowance only.

A bad value is named beside its field and nothing is sent. For dollars the line is "Enter dollars with at most two decimals, for example 12.50.". For drafts it is "Enter a whole number of drafts.". For days it is "Enter a whole number of days.". Under the fields the card says "0 means no limit of this kind.". A value of 0 means no limit of that kind: the field shows 0 with "No limit" beside it. Only all three at 0 is refused: "Set at least one of dollars, drafts or days.".

### The safety limits

A form headed "Safety limits" sets the safety limits for the advocate. The fields are:

- "Dollars for one document".
- "Dollars in one hour".
- "Dollars in one day (India time)".
- "Drafts in one day (India time)".
- "Renew the allowance by itself when it ends".

Under each field the form says "This is the default." or "Set for this advocate." followed by the default. A field that has just been changed and not saved says "Not saved yet." instead. "Back to the default" removes the advocate's own value for that field and shows the real default at once. The values shown are the limits in force for a new call. They are the advocate's own values where there are any, and the relay's defaults for the rest. The defaults come from the server setting `draftPeriod`. A saved limit still shows as the advocate's own after the side panel is closed and opened again. When the relay does not send those fields, the form makes no statement about defaults.

A value of 0 means no limit of that kind in the stored plan. The relay skips that check. The form takes 0 or an amount with at most two decimals for money and a whole number of drafts, including 0. A stored 0 is shown as 0 with "No limit" beside it. A bad value shows "Enter dollars with at most two decimals, for example 12.50." or "Enter a whole number of drafts." beside the field. When a change sets a limit to 0, the box before saving says so in plain words that name the limit, for example "Dollars in one hour will have no limit.".

A document limit above the hour limit, or an hour limit above the day limit, shows a warning but may still be saved: "Dollars for one document is above dollars in one hour. You can still save." and "Dollars in one hour is above dollars in one day (India time). You can still save.". The warning appears only once you change one of the two fields it compares, never from the values already shown. A limit of 0 is no limit and is never compared with another limit.

Press "Save" to send the changed values. A box lists each change and asks to save these changes for the advocate, by email. It asks "Save these changes for all advocates?" only for values that are for everyone, and this form is always for one advocate. Press "Yes, save these changes" to go ahead, or "Cancel" to stop.

### While the rule is off

The switch is a server setting called draftPeriod.rule. It is off by default. While it is off, nothing is stopped by an allowance or a safety limit. Every step is answered as it was before the allowance existed.

The allowance still counts. An allowance opens at the first draft. A new allowance starts at the next draft once the old one has run out. The limits are still worked out on every step, as a trial. Those are the rows that say "Would have stopped".

When the office turns the rule on, the advocate's first step closes any counting-only allowance they had and starts a new one. In "Past allowances" it is shown as "Rule changed". The new allowance starts with dollars and days fresh. Its drafts are raised to at least what the monthly limit still allows.

### Requests for more

When an advocate asks for more, the page shows a part headed "Requests for more", with the number of open requests after it. It sits directly under the alert lines. When no request is open, the part is not shown. Each row shows the advocate's email, "Asked on" and the time, the note if there is one, what they have used, the limit named when asking ("Limit named:" followed by its name) and the limit reached. A row whose advocate has no allowance figures yet says "No figures yet" in place of them.

Each row has two buttons: "Renew" and "Not now". "Renew" opens a box that asks whether to start a new allowance for the advocate with their saved limits; the box says the current one ends now. Press "Yes, renew" to go ahead, or "Cancel" to stop. "Not now" opens a box that asks whether to say not now to the advocate. Press "Yes, not now" to go ahead, or "Cancel" to stop.

A renewal closes the open request in the same step. "Not now" closes it without a renewal. When no request is open, the part is not shown.

An advocate can have one open request. A new request while one is open replaces the note and keeps the first time asked. At most five requests may be sent in one day, India time. The note is one line of at most 200 characters, and line breaks become spaces.

### Past allowances

The side panel has a table headed "Past allowances". It lists closed allowances, newest first. The columns are "Period", "From", "To", "Ended because", "Drafts", "Spent", "Average per draft" and "Days used".

"Ended because" reads "Dollars used up", "Drafts used up", "Time was over", "Renewed early", "Access removed" or "Rule changed". Dates are India dates. The table shows the newest 12 rows. Press "Show all" for the rest.

When there are none, it says "No past allowance yet.". If the list cannot be read, the page shows the reason with a "Retry" button. The table shows at most 120 past allowances.

### Reset a counter

The side panel has a form headed "Reset a counter". Under "Choose the counter to reset" it lists the four safety-limit counters: "Dollars in one hour", "Dollars in one day", "Drafts in one day" and "Dollars on one document". When there are none, it says "No counters to reset.".

Pick one, then press "Reset counter". A box asks to set that counter of that advocate back to zero. It says "Money already spent stays counted.". Press "Yes, reset" to go ahead, or "Cancel" to stop.

The reset sets that one counter back to zero. "Dollars on one document" sets every document of that advocate back to zero. Money already spent stays counted in the allowance and in the month. The other counters are not changed.

### This advocate's own limits

The side panel also has a part headed "This advocate's own limits" (it was headed Extra for this month before, and Limits before that). It holds the advocate's own extra drafting allowance for the month: the drafts a month, the reviews a month and the Indian Kanoon spend a month. It is not the "Safety limits" form. A line under the heading gives how many times the base limit an extra may be and how many advocates may hold one. An override lasts until it is changed, not only for this month.

While the daily limit rule is off, under "Drafts in one day (India time)" in the safety limits form there is a line: "Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 10." When the advocate has a bonus this month, a second line says "That includes 3 extra for this month." A button reads "Raise the monthly limit to 40" when three things are true. The daily value typed or saved is above the monthly limit. The daily box is not above the most the monthly limit can be raised to. The advocate has signed in. Pressing it opens a box that says "Drafts a month: 10 → 40" and "The monthly limit stays at 40 every month until you change it."; with a bonus it also gives the new total for this month. Press "Yes, raise it" to send only that change, or "Cancel" to stop. The daily box is not saved by this button. When the daily value is above the most the monthly limit can be raised to, no button shows and a line says "The monthly limit can be raised to at most 40.". While the daily limit rule is on, beside "Drafts a month" a note says "Not used to stop new drafts while allowances are on.".

## Spending

The page has a section headed "Spending". It is closed at first. Press "Show" to read the figures, and "Hide" to close it.

The section only counts. Its tables and chart stop nothing. No claim is refused, priced or answered differently because of a figure shown here. The list headed "Limits reached" inside the section reports limits that were reached; it is described under "Limits reached" below.

Press "Refresh" to read the figures again while the section is open.

### The table by advocate

The first table is named "By advocate". Each row is one advocate. The columns are "Advocate", "Spent this month", "Calls", "Drafts", "Average per draft", "Drafts per allowance", "Days" and "Limit reached". The last row, "All advocates", adds the rows up.

Press a column head to sort the table by that column. Press it again to reverse the order. The sorted head shows an arrow. A cell with no figure shows a dash.

"Spent this month" is all the money counted for the advocate this month. "Calls" is how many paid calls were made. "Drafts" is how many drafts are counted in the advocate's current allowance. A month is counted on the UTC clock and a day is an India day, so the first hours of the 1st, India time, can show in the month before.

An allowance, called a period, starts at the advocate's first use. Before that the advocate has no period: "Drafts" shows 0, "Days" says "No allowance started yet.", and the other period figures show a dash. On the first day "Days" says that the period began today and whether it has been used. Otherwise it gives the days since the period began and the days used.

"Average per draft" is the server's own average for drafting papers only. It leaves out reading, summaries, reviews and follow-up work. "Drafts per allowance" shows how many drafts the current allowance would buy at the advocate's average rate: the drafts counted in the current allowance times the allowance, divided by all the money settled in that allowance. It prints that number of drafts per the allowance, based on the drafts counted so far. It counts everything the advocate used, also reading, summaries and reviews. Under five drafts "Drafts per allowance" says "Too early to say" and gives the count so far.

"Limit reached" names "Dollars", "Drafts" or "Days" when the current allowance has reached that end. Otherwise it shows a dash.

Money from calls made while no allowance was running is outside the period. Money of an earlier allowance is not part of that figure. Both still count in "Spent this month". In the side panel for an advocate, the Spending lines give the days, when counting began with "Counting since", what would end the allowance, and the money "Outside the current allowance:". When there is no spending to show there, it says "No spending recorded for this advocate this month.".

### The table by paper and the day chart

The second table is named "By paper". It lists each kind of paper with its calls, its money and its "Per draft" money. The largest spend comes first. "Per draft" shows a dash for summary, review, reading and follow-up papers. When an allowance ends in the middle of a paper, that paper can count in both allowances.

Money is counted by month on the UTC clock, so the month starts at half past five in the morning India time, while a day is an India day. The first hours of the 1st, India time, can therefore show in the month before.

The chart is headed "Spent per day (India time)". Each bar is one India day, which starts at midnight India time. A day with no spend between the first and last day is drawn as zero. The line at the top marks the highest day. Press "Show as a table" for the same figures as a table, and "Show as a chart" to go back. Money that belongs to no day is shown on its own line, "Not counted by day:".

### The largest call

New in 1.17.0: the relay works out the largest call as a ceiling for one call of any configured use, not only drafting. It is a ceiling for one call, not the cost of a usual draft. The figure is not shown as a number in Spending. It is used only for the low-limit warning on the "Safety limits" form.

The relay works the figure out from its prices, its input ceiling, the output limits and the largest request it accepts. Each configured use takes its own output limit from its model setting when that setting has one. A prompt's output limit is used only when the setting has none. The figure is unknown when the prompt list or a prompt read fails, or when prices or model settings are missing. A single damaged prompt record is skipped. An unknown figure stops no work.

The relay keeps the prompt output limits for up to one minute. Press "Refresh" to read the figures again, but it reads the kept limits too. After a prompt's output limit changes, the figure can take a minute or a little longer to catch up, even if you press Refresh.

In the "Safety limits" form, a dollar limit above 0 and below this figure shows a warning: "At this limit even one long call can be refused. You can still save.". When the figure can't be worked out, the form shows this note: Largest call unknown, so the low-limit warning can't be checked.

### Limits reached

The Spending section has a list headed "Limits reached", under the figures. While the rule is off and no row was really stopped, it says "Only a trial count: nobody was stopped." under the heading. If a row was really stopped earlier and the rule is off now, it says "The rule is off now: counts from now on are only a trial." instead.

The columns are "Advocate", "Limit", "Count", "Last time" and "Result". A row names the advocate and one limit: "Dollars of the allowance", "Drafts of the allowance", "Days of the allowance", "Dollars on one document", "Dollars in one hour", "Dollars in one day" or "Drafts in one day".

"Count" is how many times that limit was reached, and "Last time" is on India's clock. "Result" says "Stopped" when a step was refused, or "Would have stopped" when the rule was off and the count was a trial only.

When there is nothing to show, the list says "No limit has been reached.".

### When the figures cannot be read

If the figures cannot be read, the section says "The spending figures could not be read. Try again." with a "Try again" button. The rest of the page keeps working.

A stored counter for one advocate, or the split by paper and day, may be damaged. A damaged counter stops nothing: no claim is refused because of it. That part is counted as zero, and the page says "Could not be read and shown as zero:" followed by the advocate's email or "the split by paper and day".

When there is nothing to show, the page says "No spending recorded this month.".

## The action log

The top of the overview shows "Last actions": the last five actions, newest first. Press "Show all", or "Audit" in the top bar, to open the full list headed "Audit". Press "Older" for the next page of rows. Press "Back" to return to the overview.

Each row shows the time on India's clock, the admin who made the change and what was changed. Rows include "changed the note of" with the email, "paused all AI", "put the switches back as before the pause", a pause or resume of one service, a change to the announcement and a shared limit change. A shared limit row names the limit and the new value.

When there are no rows the list says "No actions yet.".

The log carries counts and emails only. It never carries a note's text or case details.

## When the page is quiet or stuck

- "Loading…" while the page reads the numbers.
- "Could not reach the relay. Try again." with a "Try again" button when the page cannot reach the server.
- A refused change shows the reason in plain words; often it says "The change did not go through.", and for some refusals it says what to do instead.
- "Your session ended. Sign in again." on the sign-in screen when the sign-in has ended.
- "This page is not available." when the admin page is off at this address.
- "Refresh" reads the numbers and the last actions again.

Next: [the monthly limits](14-monthly-limits.md).
