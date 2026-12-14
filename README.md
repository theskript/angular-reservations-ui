# angular-reservations-ui

An Angular booking page for the FastAPI [reservation-api](https://github.com/theskript/reservation-api), built as a demonstration of how a front end should handle that API's rules: idempotent creation, slots that can be taken at any moment, holds that expire, optimistic concurrency and errors as `application/problem+json`. The page is for an invented venue, Alder Courts. All names and data are invented.

It is a standalone-component Angular application with signals, RxJS for the HTTP calls, a reactive form, functional HTTP interceptors, plain CSS, Vitest unit tests and Playwright end-to-end tests with an axe accessibility scan.

## The problem

Two people reach for the same slot, a request times out and the user presses the button again, a hold runs out while the page is open, or a stale screen confirms something that has since been cancelled. The API gives each of these one clear answer; the page has to show that answer without double booking, without overwriting newer state and without leaving the user guessing.

## How the API's rules show in the page

| API behaviour | What the page does |
| --- | --- |
| `POST /reservations` needs an `Idempotency-Key` | A fresh key (`crypto.randomUUID()`) per user intent. Retry sends the same key. Changing the slot or the email makes a new intent and a new key. |
| 201 for a new hold, 200 for a replay | A 200 says the request had already been processed and shows the existing hold. The page reads the status code, not the `Idempotent-Replay` header. |
| 409 `slot_taken` | Message in the live region, selection cleared, the slot list fetched again so the slot shows as held. No retry is offered. |
| 409 `hold_expired` on confirm | The reservation is read again and shown as expired. Confirm stays disabled. |
| 409 `invalid_state` on confirm | The reservation is read again and the message names its state. |
| 412 `version_mismatch` on confirm | The reservation is read again, the list is updated and the page says it changed. Nothing is resent and nothing is overwritten. |
| 428 `precondition_required` | Cannot be reached from the page, which always sends `If-Match`; it would show the service's text. |
| 422 `validation` | A `customer_ref` problem is shown under the email field; any other problem is shown in the live region. |
| 422 `idempotency_conflict` | Message; the next press of Hold this slot is a new intent with a new key. |
| 404 `not_found` | A missing reservation is removed from the list; a missing resource reloads the resource list. |
| 5xx, no response, or no answer within 10 seconds | The request is kept and a Retry button resends it with the same key. |
| `held_until` | A countdown driven by an injected clock service. A hold past its time shows as expired and cannot be confirmed. |
| Confirm needs `If-Match: <version>` | The version last seen is sent as `If-Match`. |
| Cancel is idempotent | Cancel updates the row; cancelled and expired rows can be removed from the list. |

The API has no endpoint that lists reservations, so the page keeps the ids of the holds it created in session storage and reads each one again when the page loads.

## Decisions and their costs

- **The idempotency key lives with the intent, the header is added by an interceptor.** The store creates the key and keeps it only after a retryable failure; the key travels to a functional interceptor in an `HttpContext` token. Cost: the pieces are in three files, and the key is in memory only. If the page is reloaded after a lost response, the next attempt has a new key, and if the first request did succeed the user meets `slot_taken` on their own hold.
- **Errors become one `ApiError` in an interceptor.** The components and the store never read an `HttpErrorResponse`. Cost: anything the interceptor cannot classify (a proxy page, a non-problem body) has no code and is shown with generic text.
- **Signals for state, RxJS for the requests.** Slot loading uses `switchMap`, so an older request is cancelled when the date changes. Cost: two models in one store.
- **One `busy` flag for every action.** Simple and safe against double clicks. Cost: it disables unrelated buttons while a request is in flight.
- **Expiry is computed in the browser from an injected clock.** The countdown and the Expired label follow the clock service, so they can be tested. Cost: a browser clock that differs from the server's shows the wrong second; the server stays the authority, because Confirm still returns `hold_expired`.
- **The email is sent as `customer_ref`.** The API calls it an opaque reference and stores no personal data, so a real deployment would send an account id. Here it is lower-cased and sent as is, and the name is only used in the message on the page. Cost: the demo breaks the API's own intent for that field.
- **Times are shown in UTC.** The API's slots are UTC only. Cost: a visitor in another time zone has to convert.
- **Plain CSS, system fonts, no UI framework.** Cost: every component is hand-styled.
- **The end-to-end API is a fake written in the test code.** Cost: it can drift from the real service; it was written from `openapi.json` and the reservation-api tests and is not checked against a running service.

## Run

Node.js 22 or later.

```sh
npm ci
npm start
```

`npm start` serves the page at `http://localhost:4200` and forwards `/api` to `http://127.0.0.1:8000`, removing the `/api` prefix (see `proxy.conf.json`). Start the API first, following the reservation-api README:

```sh
git clone https://github.com/theskript/reservation-api
cd reservation-api
python3 -m venv .venv
source .venv/bin/activate
pip install -e '.[dev]'
python -m reservation_api.migrate up
python -m reservation_api.seed
HOLD_MINUTES=2 uvicorn reservation_api.main:app --reload
```

The seed data holds rooms and a studio, so the Resource list shows those names; the page shows whatever resources the API returns. `HOLD_MINUTES` shortens the hold so expiry is easy to see.

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Production build into `dist/`. |
| `npm test` | Unit tests once, with no watch. |
| `npm run typecheck` | TypeScript check of the app, the unit tests and the end-to-end tests. |
| `npm run e2e` | Playwright tests against `ng serve --configuration production` on port 4300. Uses the system Chrome; with `CI` set it uses Playwright's Chromium (`npx playwright install chromium`). |

## Running in isolation

Neither test level needs the API. The unit tests use Angular's `HttpTestingController`. The end-to-end tests intercept every `/api/` request in the browser with `page.route` and answer from an in-memory fake (`e2e/fakeApi.ts`).

## What is tested

Unit tests (Vitest through `ng test`, jsdom; see the test output for the count):

- The API service: exact URLs, methods, bodies, the `Idempotency-Key` header on create and the `If-Match` header on confirm.
- Keys: the same key on a retry of one intent, a new key for a new intent, for changed details and for a new hold after a success.
- The interceptors and each error code, including a network failure, a 5xx and a timeout.
- The store: slot loading and cancellation, hold, replay, every mapped error, confirm and its re-read paths, cancel, and the holds kept in session storage.
- Expiry arithmetic with a fake clock, and the system clock's tick.
- The form: validation messages, `aria-invalid` and `aria-describedby`, the error summary, focus on the first invalid field.
- The slot list and the holds panel as components, and the whole page against a mocked HTTP layer.

End-to-end tests (Playwright, Chrome, `e2e/`):

- A hold, then a confirm with `If-Match`.
- A lost response and a network failure, each followed by Retry, with the keys read from the captured requests, and a new key for the next hold.
- `slot_taken` with the refreshed list, a stale confirm, an expired hold with a controlled clock, a keyboard-only hold.
- An axe scan with no violations on the main page, with the form errors showing, with a service error showing and with a hold present.
- No request leaves the page's origin, and every fetch goes to `/api/`.

## What this does not show

- No authentication, no real payment and no user accounts; the only identifier is the `customer_ref` text.
- The page is checked against the reservation-api contract as documented in its README and `openapi.json`. It has not been run against a deployed service, and no run against a live instance is claimed.
- axe finds only part of the accessibility problems. No screen reader was used, and nothing was tested with zoom, high-contrast modes or voice control.
- Only Chrome is tested.
- No server-side rendering, no internationalisation and no offline support.
- Time zones: the page shows UTC only.
- Holds the page does not know about, for example from another browser, are not listed.

## Licence

MIT. See `LICENSE`.
