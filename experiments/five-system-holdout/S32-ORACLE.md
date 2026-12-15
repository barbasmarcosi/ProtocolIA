# S32 — running the original Blog as the oracle

Black-box observations of the original Blog API, made on 2026-12-15 before any contract was written. All accounts and records are synthetic. The original's business-logic source was not read; only its build and setup files were used.

## How the oracle runs
- **Build:** the system's directory at EMB `1e2e8127`, built with Maven in the `maven:3.8-openjdk-8` image. The system's own `pom.xml` sets no Java level, and EMB normally builds it under a parent POM, so the build passes `-Dmaven.compiler.source=1.8 -Dmaven.compiler.target=1.8`. Tests are skipped in the build; they are the original's unit tests, not acceptance.
- **Database:** `mysql:8.0`, initialised with EMB's `dockerfiles/additional_files/blogapi/blogapi.sql` (the same tables as the system's own `src/main/resources/blogapi.sql`) and EMB's `data.sql`, which adds two synthetic accounts, `user` and `admin`, whose password is in EMB's `auth/blogapi-auth.yaml`.
- **Schema gap:** the shipped DDL has no `categories` table and no `posts.category_id`, which the application uses. With it as shipped, `GET /api/posts` answered 500 (`Unknown column 'post0_.category_id'`). The oracle therefore runs with `--spring.jpa.hibernate.ddl-auto=update`, a configuration switch that lets Hibernate add what the mapping needs. No source file was changed.
- **Admin fixture:** EMB's `data.sql` gives both accounts only `ROLE_USER`, so no admin exists and every admin-only operation answers 403. The README describes admin operations, so the oracle fixture adds one row, `user_role(user_id=2, role_id=1)`, making `admin` an administrator. The generated apps need an equivalent bootstrap administrator.

## Wire formats seen
- **Pages:** `{"content":[...],"page":0,"size":30,"totalElements":n,"totalPages":n,"last":bool}`; default size 30; `page=-1&size=1000` answers 400 with an empty body.
- **Validation errors (400):** `{"error":"Bad Request","status":400,"messages":["field - message", ...],"timestamp":...}`. The order of `messages` varied between two identical requests.
- **Framework errors (401, 403, some 400 and 500):** Spring's default `{"timestamp","status","error","message","path"}`.
- **Application refusals:** `{"success":false,"message":"You don't have permission to ..."}`, mostly with 401, once with 403 (`DELETE /api/users/{username}` by an admin).
- **Missing records:** 404 with an empty body.
- **Timestamps:** `createdAt`/`updatedAt` as ISO instants, with milliseconds right after a write and without them on later reads.

## Behaviour seen (selection)
| Area | Observation |
|---|---|
| Sign-up | 201 `{"success":true,"message":"User registered successfully"}`. First and last name 4–40, username 3–15, password 6–20, email well-formed. Duplicate username or email answers **500** with "Username is already taken" / "Email is already taken". Names are stored lower-cased. |
| Sign-in | By username or email; 200 `{"accessToken","tokenType":"Bearer"}`; wrong password 401. |
| Users | `me` returns id, username, first and last name; `profile` adds joinedAt, email, address, phone, website, company and `postCount`, and is public; availability checks return `{"available":bool}` and 400 without the parameter. Updating another user's profile answers 401 with an application refusal. `setOrUpdateInfo` stores a nested address (with geo) and company. |
| Admin | With the admin fixture: `POST /api/users` 201; `giveAdmin` and `takeAdmin` answer **500** "No message available"; `DELETE /api/users/{username}` answered 403 for another user's account. |
| Categories, tags | Any signed-in user can create; empty category name accepted; delete by a non-owner 401. Category reads list its posts. |
| Posts | Title at least 10 and body at least 50 characters; unknown `categoryId` 404 with empty body; tags given by name are created on the fly. Every read that serialises a post (`GET /api/posts`, `/api/posts/{id}`, `/api/posts/tag/{id}`, `/api/users/{username}/posts`) answers **500** (Jackson cannot serialise a lazy proxy); `/api/posts/category/{id}` answers **500** with a type error. Edit or delete by a non-owner 401. |
| Comments | Body at least 10 characters; the response carries the author's name and email. Edit or delete by a non-owner answers **500** "You don't have permission"; delete by an admin answered 500 before the fixture and 404 after. |
| Albums, photos | Album titles are unique (a duplicate answers **500**); `GET /api/albums` answers **500** (lazy proxy); adding a photo to another user's album 401; edit by a non-owner **500**, by an admin 200. |
| Todos | Only the owner can read, edit, complete or delete (others 401); `complete` and `unComplete` flip `completed`. |

## What this means for S32
Many original answers are server errors that come from defects in the original, not from its requirements. Amendment A1 in [S32.md](S32.md) says how those scenarios are counted.
