# Error and edge-case paths (Part A audit, 30 November 2026)

What a person saw before this work, and what they see now. "Fixed" rows have a
regression test; "OK" rows were checked and needed no change.

| Path | Before | Now | Status |
|---|---|---|---|
| Forgot password | No way to reset a password | "Forgot password?" on sign-in, a neutral "if an account exists" message, 60 s resend, `/reset-password` page, expired-link message with a new-link form | Fixed (A1) |
| Wrong password | "The email or password is incorrect." | Same, plus "Forgot password?" next to it | OK |
| Unconfirmed email | Told to confirm, no way to get a new link | "Send the confirmation email again" button | Fixed |
| Too many sign-in attempts | "Wait 15 minutes" (login limiter, 429) | Unchanged | OK |
| Session expired mid-task | "Sign out and sign in again"; page and typed text lost | Signs out on this device, explains it, returns to the same page; preferences, change request and new-trip details kept as drafts | Fixed |
| Invitation invalid, expired or revoked | One message, no next step | Adds "Ask the trip administrator for a new one." | Fixed |
| Invitation to a finalized or archived trip | Joined anyway, then could not enter preferences | Refused with a clear reason (`trip_closed`); an existing member is welcomed back | Fixed |
| Already a member | "You're already part of this trip. Welcome back." | Unchanged | OK |
| Page fails to render, or a page file is missing after a deploy | Blank page | "This page could not open", nothing lost, Try again / Back to your trips | Fixed |
| No network | "Could not reach the backend…" with Try again on pages | Unchanged | OK |
| Generation fails | A general message | The stage that stopped (flights, research, planner, validation, save) and "Your preferences and current proposals are unchanged" | Fixed |
| Revision fails | Plain text, no stage | The stage and "Your proposal is unchanged" | Fixed |
| Regenerations per day | Card with the time to try again | Unchanged | OK |
| Flight checks per hour | "Try again after {time}" | Unchanged | OK |
| Double-clicking submit buttons | Buttons disabled while sending; generation also locked in the database | Unchanged (checked every form) | OK |
| No trips | "Where are we going next?" with Create / Join | Unchanged | OK |
| Waiting for members | "Waiting for members' preferences" | "Waiting for Ziyad and Ali" by name, to every member | Fixed (A3) |
| No proposals yet | Readiness line under the proposals | The trip status says who generates them and when | Fixed (A3) |
| Leaving or finalizing | Confirmation dialogs spelling out the consequence | Unchanged | OK |
| Finalizing an incomplete or out-of-date plan | — | One-line "Missing: …" check, button locked until ready | OK (US-23) |

## First-time user (A3)

- The trip status now answers three questions: the stage (collecting preferences,
  preparing proposals, choosing a proposal, final plan), what to do now (with a
  button), and who the group is waiting for.
- Price labels (Source-backed, Estimated, Rough estimate) explain themselves on hover
  and to screen readers. Every price already shows what it covers (per person, per
  night) and when it was last checked.
- Short hints explain the administrator and member roles and what a version is.
- The fit score already had a hint.
