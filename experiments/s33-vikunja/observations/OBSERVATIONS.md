# Authorised observations for the translator

The translator may use the swagger, the functional documentation, the inventories and this file. Everything below is public behaviour seen through HTTP requests against the oracle (no source code). Where it contradicts the swagger, the served behaviour is what the scenarios exercise.

## Routes and parameters
1. Updating a label is `POST /labels/{id}`; `PUT /labels/{id}` answers 405.
2. `POST /projects/{projectID}/users/{user}` and `DELETE /projects/{projectID}/users/{user}` identify the sharee by **username**; a numeric id answers 404 with code 1005.
3. `POST /teams/{id}/members/{user}/admin` identifies the member by **username**, like `DELETE /teams/{id}/members/{username}`.
4. A user's avatar is served at `GET /avatar/{username}?size=N` and needs a valid token (401 without). It returns an image (`image/svg+xml` for initials, the uploaded image otherwise).
5. `POST /user/settings/general` answers 400 unless the body carries `overdue_tasks_reminders_time` (for example `"9:00"`). The web client always sends the whole settings object.
6. `GET /migration/{todoist|trello|microsoft-todo}/status` answers 404 when that migrator has no client credentials configured.
7. `POST /user/export/request` starts an export that is produced in the background and announced by mail; `GET /user/export` is `{}` until it exists; `POST /user/export/download` with the password returns the zip, 404 before it exists.

## Shapes seen in responses
8. Creating a project (`PUT /projects`) returns the project with `views`: four views in the order list, gantt, table, kanban. The kanban view has `done_bucket_id` and `default_bucket_id`.
9. Unset dates are returned as `0001-01-01T00:00:00Z`, not null.
10. A project share answer is `{id, username, permission, created, updated}`; a team share answer is `{id, team_id, permission, created, updated}`.
11. Errors carry `{code, message}` with the numeric codes of the errors documentation; validation errors may add `invalid_fields`. Some refusals have no code: `{"message": "Forbidden"}` (403) and `{"message": "You don't have the permission to see this"}` (403).
12. Lists answer with headers `x-pagination-total-pages` and `x-pagination-result-count`.
13. A webhook's `secret` is returned when it is created; the list returns it as an empty string. Changing a webhook's events (`POST /projects/{id}/webhooks/{webhookID}`) takes the whole webhook object: without `target_url` it answers 412.
13b. `GET /projects/{id}/shares/{shareID}` answered 404 (code 3006) for a link share that the list `GET /projects/{id}/shares` returned. This looks like a defect of the original (ORACLE.md D3); the swagger describes a read of one share.
14. Registration returns the user without a token; the token comes from `POST /login` as `{token}`.

## Mail (O-mail only)
15. Mailed links carry the token as a query parameter: `?userEmailConfirm=…`, `?userPasswordReset=…`, `?accountDeletionConfirm=…`. The welcome mail carries the confirmation link.
16. With the mailer on, a newly registered user can still log in before confirming in this configuration.
