# Affiche

A wall of films and series for people who don't know what to watch. It refreshes itself twice a day.

## Set it up (once, about 15 minutes)

1. **Get a free TMDB key.** Create an account on https://www.themoviedb.org, open Settings, then API, and ask for a key for personal use. Copy the "API Key" (32 characters).
2. **Create the project.** On GitHub, create a new public repository called `affiche` and upload everything in this folder, including the hidden `.github` folder.
3. **Turn the website on.** In the repository: Settings, Pages, Source: **GitHub Actions**.
4. **Add the key.** Settings, Secrets and variables, Actions, New repository secret. Name: `TMDB_KEY`. Paste the key there and nowhere else.
5. **Start it.** Actions, Update Affiche, Run workflow. A few minutes later the site is at `https://YOUR-NAME.github.io/affiche/`.

Optional: a free OMDb key (https://www.omdbapi.com/apikey.aspx), saved the same way as `OMDB_KEY`, adds IMDb scores and more Rotten Tomatoes scores, mostly for series.

## What the robot does

- Runs at about 4:23 and 16:23, Paris time (GitHub can start it late).
- Reads what is on each platform in France, official posters and trailers from TMDB.
- Reads Netflix's own Top 10 for France from its public page. If that page changes, it falls back to popularity.
- Reads release dates and adds them to the ones in `app/coming.js`. What has just arrived stays for three weeks.
- Reads Rotten Tomatoes scores from Wikidata, and remembers them in case Wikidata does not answer.
- Remembers which films were already on each platform, so a film that joins one counts as new.
- If the result looks wrong, it stops and the site keeps the last good version. GitHub emails you.

## Good to know

- The key stays on GitHub. It is never in the website.
- Profiles stay in each browser, or follow you to every device: a second repository, `affiche-data`, keeps them encrypted. Its GitHub token is made by the owner at `#setup` on the site and stored encrypted too. One code of 12 letters and numbers opens it, once per device. A copy of this project needs its own repository names at the top of `app/sync.js`.
- "Copy to another device" makes a one-time copy with a link or a QR code. The list travels inside the link itself and is never sent to a server.
- The robot also keeps a library of about 2,000 excellent films and series from any year (`library.js`). Suggestions come from there and from the wall; `app/picks.js` chooses them.
- Lists from Trakt, Letterboxd or IMDb can be brought in as a file. It is read on the device.
- Each profile has its own language: English, French, Spanish or German. The words are in `app/lang/`; titles and stories in that language come from TMDB with each update.
- The PIN of a profile keeps people on the same device out of it. The code is what protects the saved data.
- Crunchyroll, MUBI, TF1+ and M6+ show up once you tick them in Filters.
- TMDB is free for non-commercial use. The credit in About must stay.
