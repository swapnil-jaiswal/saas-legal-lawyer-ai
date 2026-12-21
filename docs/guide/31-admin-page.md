# The admin page: shared limits, alerts, Pause all AI and the advocate note

This page is for the person who runs Arzi for the office. It is not for the advocate. Sign in with the office account to open the page headed "Arzi Admin". The top bar has three buttons: "Refresh", "Audit" and "Sign out".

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

A value for Indian Kanoon above the office's own monthly limit shows a warning. It says "This is above your own limit" and then "Indian Kanoon will charge you more than you planned.".

A box under the warning must be ticked before "Change limit" works.

If each advocate's own allowance for Indian Kanoon is 0, the form says "Indian Kanoon limit is 0, so lookups stay off.".

The Drafting form carries a note of its own about the AI provider's console. Its own usage limit there "must be at least this high too, or drafting stops there first.".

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

## Spending

The page has a section headed "Spending". It is closed at first. Press "Show" to read the figures, and "Hide" to close it.

The section only counts. It stops nothing. No claim is refused, priced or answered differently because of a figure shown here.

Press "Refresh" to read the figures again while the section is open.

### The table by advocate

The first table is named "By advocate". Each row is one advocate. The columns are "Advocate", "Spent this month", "Calls", "Drafts", "Average per draft", "Drafts per" the current allowance, "Days" and "Limit reached". The last row, "All advocates", adds the rows up.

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
