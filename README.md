# Second Serving

A Bengaluru kitchen with 18 spare portions can paste its closing-time message, review a proposed listing and share one pickup. A volunteer reserves the batch and confirms collection with the donor’s six-digit code. Confirmed handovers determine the community impact totals.

The app includes a supervised food classifier that runs on the server without credentials, model downloads or external inference. Donors can inspect the source text and closest training example, then correct any suggested field.

## Run locally

Use Python 3.10 or newer and Node.js 22.12 or newer. From this directory on Windows, run the following commands in PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci
npm run build
.\.venv\Scripts\python.exe app.py
```

Open [the local rescue board](http://127.0.0.1:8765). On macOS or Linux, use `.venv/bin/python` as the environment’s interpreter. The React frontend is built into `public/build`; Flask serves it when present and retains the original static page as a fallback. Once dependencies are installed, the app works without internet access. All illustrations, styles and scripts are bundled.

The first launch creates a SQLite database and six fictional listings with pickup windows relative to launch time. After all six windows end, the next board visit creates a fresh practice batch and preserves prior reservation and collection history. To start a blank board without practice batches, run `python app.py --empty --db data/community.sqlite3`. Existing databases keep their records across restarts.

## A 90-second walkthrough

1. Open **Post surplus food**, choose **Use example**, then **Extract details**. The cinnamon-swirl message produces seven suggestions. Open **Why these suggestions?** to inspect the evidence. Edit a field and extract again to see your correction preserved. Publish the reviewed listing.
2. Open the same local URL in a private browser window to act as a volunteer. Filter by Indiranagar and Bakery, select the new listing and reserve it. The pickup point appears under **My activity**.
3. In the original donor window, open **My activity** and select the listing to read its six-digit code. Enter that code in the volunteer window to confirm collection.
4. Open **Impact**. The posted example’s 18 portions count once. Each built-in listing marked **Demo** also supports a single-browser walkthrough. Those collections appear under **Practice collections**.

## How AI contributes

The local model learns word and character-fragment weights from 72 labelled food descriptions. At inference it compares the donor’s description with those examples using TF–IDF cosine similarity and the two nearest examples in each category. Weak matches and close ties leave the food type for the donor. Character fragments help with variants such as “biryani” and “biriyani”.

Portion counts, pickup windows and neighbourhoods use constrained extraction. Conflicting quantities or neighbourhoods trigger a review message. Reading a note only prepares a draft. Publishing and confirming collection each require a separate user action.

**Optional Gemini reader.** When the server has a `GEMINI_API_KEY`, the donor can select **Gemini · send this note to Google** inside the form. Gemini extracts literal food-name, donor and pickup-point spans from less structured wording. The server accepts only source substrings within field limits. The local classifier still suggests the category. A timeout, malformed response or exhausted budget returns a local draft with an explanation. Each installation allows 30 cloud requests per UTC clock hour. The default model is `gemini-3.5-flash-lite` and `GEMINI_MODEL` can override it. [Gemini structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output)

## How it works

- **Frontend.** Responsive HTML, CSS and browser-native JavaScript modules. Labelled form controls, native modal dialogs, keyboard focus indicators, a skip link and announced status updates support the main workflow.
- **Backend.** Flask serves the frontend and JSON API. SQLite stores offers and the signing secret. Signed browser sessions establish donor and volunteer ownership. Keep the same browser session to manage a listing. Clearing its cookies loses access.
- **Reservations.** An immediate SQLite transaction checks the current state before making a change. Posting retries reuse a submission ID. A volunteer can release a reservation and a donor can withdraw an open listing. Deadlines are enforced on the server.
- **Handover.** The donor sees the current code after reservation. A wrong code leaves the listing reserved. Five consecutive misses trigger a one-minute cooldown. The board requests fresh availability every 30 seconds while visible.
- **Privacy.** Public listings omit pickup instructions, session identifiers and handover codes. The frontend inserts user text through DOM text nodes. Writes validate the session, request header, origin, body size and input fields.

## Verify

```powershell
.\.venv\Scripts\python.exe -m unittest -v
.\.venv\Scripts\python.exe food_model.py
npm run check
```

The backend and model suite runs against disposable databases. It covers simultaneous reservations, exactly-once impact, code visibility, expiry, restart persistence, model abstention, ambiguous inputs, cloud response validation and offline fallback. Activate the Python virtual environment before running the npm checks; `npm test` runs both the Vitest frontend tests and Python backend suite, and `npm run check` also runs lint, type checks, and a production frontend build.

The classifier matched the expected outcome on all 30 authored evaluation messages, including 6 messages with no identifiable food type. The 24 food messages contain familiar food vocabulary in new wording. Both datasets are included in `model_data/`. This measures performance on a small controlled set. Field accuracy on independently collected donor messages remains unmeasured.

The browser suite starts a disposable server and opens independent donor and volunteer sessions at desktop and mobile sizes. It checks the complete 18-portion handover and runs axe accessibility scans on five UI states. Run these commands in `qa/` with Node.js 24 and the project's Python environment active.

```sh
npm ci
npx playwright install chromium
node verify.mjs
```

Set `BROWSER_CHANNEL=chrome` to use an installed Chrome browser. The GitHub Actions workflow repeats the backend, model and browser checks on pushes and pull requests.

## Serve a shared installation

Install `requirements-serve.txt` in the Python environment. Run Waitress behind an HTTPS reverse proxy on the same machine, using a writable persistent SQLite volume. Set `SECOND_SERVING_HOST` to the public hostname, `SECOND_SERVING_DB` to the database path, `SECOND_SERVING_DEMO=0` for a new community-only database and `HTTPS_ONLY=1` to require secure cookies. Forward the original Host header from the proxy.

```sh
python -m waitress --listen=127.0.0.1:8765 --call app:create_app
```

## Deploy on Vercel

The project is configured for Vercel's Python runtime and builds the React/TypeScript frontend with Vite. Create a Neon PostgreSQL database and add its pooled connection string as the `DATABASE_URL` environment variable in the Vercel project settings. The `api/index.py` function runs the Flask app, with requests rewritten to it so both the built frontend and `/api/*` endpoints reach Flask. The app creates its tables on first start. If `DATABASE_URL` is missing, the frontend remains available and the API returns a clear setup error instead of crashing. Add `GEMINI_API_KEY` only if you want to enable the optional Gemini reader. `SECOND_SERVING_DEMO=0` disables the sample listings in a new database. For a custom domain, add its hostname as `SECOND_SERVING_HOST` so Flask accepts requests for it.

Do not use the local SQLite database for a Vercel deployment: function filesystems are temporary and are not shared across instances. Keep `DATABASE_URL` configured in every Vercel environment (production, preview and development) that should use the board.

## Scope

Browser sessions identify donors and volunteers within an installation. The pickup window reflects donor-stated availability. The handover code records a donor–volunteer confirmation. Identity, food condition and eligibility for redistribution require independent checks in a real service.
