# Owner's setup checklist

These accounts are needed before stage 1 can be tested end to end. None is needed for stage 0. Menu names on each service may differ slightly from the wording here.

Never paste a key, secret or token into this repository, an issue, a pull request or a chat. Keys go only into the relay's secret settings.

| # | Account | What to create | Needed for |
| --- | --- | --- | --- |
| 1 | Anthropic Console | A workspace used only for this app, with a monthly spend limit of 20 US dollars, and one API key in that workspace | Drafting |
| 2 | Cloudflare | A free account. The site (Pages) and the relay (Workers) are created during stage 1 | Hosting |
| 3 | Google Cloud | A project with an OAuth client of type "Web application", used for sign-in and for the app's own folder in the user's Google Drive | Sign-in and sync |
| 4 | Indian Kanoon | An API account. It is prepaid after the free development credit | Citation check |

After each account exists, tell the build session that it is ready. Detailed click-by-click steps will be added to this folder when each one is first needed.

## Repository visibility

This repository stays public during development, by the owner's decision. The code moves to a fresh private repository when the product reaches a working stage.

Safeguards while it is public:

- Secret scanning and push protection are turned on (repository Settings, then "Code security").
- API keys and client secrets live only in GitHub and Cloudflare secret settings.
- The drafting prompts are not committed. The relay loads them from its private storage, and tests use short placeholder prompts.
- No sample drafts, lawyer feedback, prices or client data are committed. Test fixtures are small and invented.
