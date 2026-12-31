# The admin page: drafting allowances, safety limits, a reset and requests for more

This page is for the person who runs Arzi for the office. It covers the drafting allowance of each advocate. Open the side panel by pressing the advocate's email. The rest of the page is described in [the admin page](31-admin-page.md).

## The drafting allowance card

The card is headed "Drafting allowance". An allowance starts at the advocate's first draft. Before that the card says "The allowance starts with the first draft.". After that the card gives the date it began with "Began". It gives the drafts used of the drafts allowed, the money spent of the money allowed, the day of the days allowed and the days used.

The allowance ends when its dollars, its drafts or its days are used up, whichever comes first. The card then adds "Ended on" and the date. It gives the reason: the dollar allowance is used up, the draft allowance is used up, or the days have passed.

Only you renew an allowance. The advocate cannot renew it.

## Renew and Renew with changes

Press "Renew" to start a new allowance with the values the advocate has now. A box asks you to confirm and says the current one ends now. Press "Renew" in the box to go ahead, or "Cancel" to stop.

Press "Renew with changes" to give the new allowance other values. The fields are "Dollars", "Drafts" and "Days". Press "Renew with these values" to go ahead, or "Cancel" to stop. Tick "Keep these values for this advocate" to save the new values for later allowances too. Without the tick, the new values apply to this allowance only.

A bad value is named beside its field and nothing is sent. The lines are "Enter dollars with at most two decimals, for example 12.50.", "Enter a whole number of drafts." and "Enter a whole number of days.". Under the fields the card says "0 means no limit of this kind.". A field set to 0 shows "No limit" beside it. All three at 0 is refused: "Set at least one of dollars, drafts or days.".

## A renewal waiting after sign-out

New in 1.17.0: if the answer to a renewal was lost before you signed out, the page keeps that renewal for the same advocate in the same tab. An answer is lost on a network error, a busy answer or a 503. A renewal whose answer is lost after you sign out is not kept. One already kept from an earlier lost answer stays if a second try is waiting when you sign out, and you can finish it after signing in. A kept renewal is dropped after 24 hours, once an answer arrives, or after a successful figures check.

Sign in again and open the same tab. A plain renewal is one sent by pressing "Renew", with no change to the plan and no tick to keep the values. Press "Renew" and the page sends it once more under the same request. The relay applies it at most once.

If the lost renewal changed the plan or asked to keep the values, one press does not send it again. Press "Renew" or "Renew with changes". A press on "Renew with changes" asks for the figures check even when you leave every value as it was. The page reads the figures again and shows "The last renewal may have gone through.". It asks you to "check it, and renew only if it is still needed.". Check the allowance shown here. Press "Renew" again only if it is still needed. If the figures cannot be read again, the page says "The last change may have gone through. Refresh before trying again.".

## Automatic renewal

Each advocate has their own setting for it. In the safety limits form the tick is "Renew the allowance by itself when it ends". When it is on, the next allowance starts at once with the same values when the old one ends. The tick is off by default.

## The safety limits

A form headed "Safety limits" sets the safety limits for one advocate. The fields are "Dollars for one document", "Dollars in one hour", "Dollars in one day (India time)" and "Drafts in one day (India time)". The day and its drafts are counted in India time. The hour is the last 60 minutes.

A value of 0 means no limit of that kind. The form shows 0 with "No limit" beside it. A bad value shows its error beside the field. Press "Save" to send the changed values. A box lists each change and asks to save these changes for the advocate, by email. It asks "Save these changes for all advocates?" only for values that are for everyone, and this form is always for one advocate. Press "Yes, save these changes" to go ahead, or "Cancel" to stop.

The form shows where each value comes from. For a default value it says "This is the default.". For a value set for this advocate it says "Set for this advocate." and gives the default. A value changed and not yet saved says "Not saved yet.". Press "Back to the default" to remove the advocate's own value and show the default.

New in 1.17.0: a limit you have typed stays as typed if the saved figures arrive late. A late answer fills only fields you have not changed. When you open another advocate, the form starts again from that advocate's saved values. Your typed value still says "Not saved yet." until you save it.

A document limit above the hour limit, or an hour limit above the day limit, shows a warning. The lines are "Dollars for one document is above dollars in one hour. You can still save." and "Dollars in one hour is above dollars in one day (India time). You can still save.". A dollar limit so low that even one long call could be refused shows "At this limit even one long call can be refused. You can still save.". When the largest call can't be worked out, the form shows this note: Largest call unknown, so the low-limit warning can't be checked. A change to 0 is named in the box before saving, for example "Dollars in one hour will have no limit.".

While the daily limit rule is off, the form shows under "Drafts in one day (India time)" the line "Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is 10." and, where the daily value is above the monthly limit, a button "Raise the monthly limit to 40" that raises the monthly limit with one change of its own. The button and its box are described under "This advocate's own limits" in [the admin page](31-admin-page.md). While the rule is on, no such line or button shows.

## Reset a counter

The side panel has a form headed "Reset a counter". Under "Choose the counter to reset" it lists the counters: "Dollars in one hour", "Dollars in one day", "Drafts in one day" and "Dollars on one document". When there are none, it says "No counters to reset.".

Pick one, then press "Reset counter". A box asks to set that counter of that advocate back to zero. It says "Money already spent stays counted.". Press "Yes, reset" to go ahead, or "Cancel" to stop. The reset sets that one counter back to zero. Money already spent stays counted in the allowance and in the month. The other counters are not changed.

## Requests for more

When an advocate asks for more, the page shows a part headed "Requests for more". It sits under the alert lines. Each row shows the email, "Asked on" the time, the note, the usage and the limit reached. A row with no figures yet says "No figures yet". Each row has two buttons: "Renew" and "Not now".

Press "Renew" to start a new allowance for the advocate with their saved limits. A box asks you to confirm and says the current one ends now. Press "Yes, renew" to go ahead, or "Cancel" to stop. Press "Not now" to answer the advocate with no renewal. A box asks you to confirm. Press "Yes, not now" to go ahead, or "Cancel" to stop.

A renewal or "Not now" closes the request in the same step. An advocate can send at most five requests in one day, India time. When no request is open, the part is not shown.

## Past allowances

The side panel has a table headed "Past allowances". It lists closed allowances, newest first. The columns are "Period", "From", "To", "Ended because", "Drafts", "Spent", "Average per draft" and "Days used". "Ended because" reads "Dollars used up", "Drafts used up", "Time was over", "Renewed early", "Access removed" or "Rule changed". The table shows the newest 12 rows. Press "Show all" for the rest. When there are none, it says "No past allowance yet.".

## While the switch is off

The switch for allowances is a server setting. It is off by default. While it is off, nobody is stopped by an allowance or a safety limit. The limits only count.

In the Spending section, the list headed "Limits reached" shows a row for each limit reached. A row says "Would have stopped" when nobody was really stopped. While the rule is off and no row was really stopped, the list says "Only a trial count: nobody was stopped.". If a row was really stopped earlier and the rule is off now, it says "The rule is off now: counts from now on are only a trial." instead.

Next: [The drafting allowance](32-your-allowance.md).
