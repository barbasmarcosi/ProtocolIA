#!/usr/bin/env python3
"""S33 functional requirement inventory (fixed before translation).

Each requirement restates, in our own words, one behaviour that the pinned
sources state. Sources: SWG = swagger.json description of an operation or
field; DOC-x = website usage page at the pinned docs commit; E2E-x / WT-x =
the name of an original test (its name only states the behaviour).
Evaluation kinds: HTTP (black-box API), BROWSER (UI journey), TIMED (needs the
server clock or a background job), MAIL (needs a local mail sink), EXTERNAL
(needs a third-party service; outside the local denominator).
Usage: python3 -I requirements.py <out dir>
"""
import json, sys
R = []
def r(area, rid, kind, text, sources, ops=()):
    R.append({'id': rid, 'area': area, 'kind': kind, 'statement': text, 'sources': list(sources), 'operations': list(ops)})

# A. Identity and authorization
r('A','A01','HTTP','A visitor can register with username, email and password; registration returns the new user without the password.',['SWG POST /register','E2E user/registration'],['POST /register'])
r('A','A02','HTTP','Registration rejects a username or email that is already taken.',['SWG POST /register','WT register_test'],['POST /register'])
r('A','A03','HTTP','Login with username and password returns a JWT; a wrong password or unknown user is refused.',['SWG POST /login','E2E user/login','WT login_test'],['POST /login'])
r('A','A04','HTTP','Every secured operation refuses a request without a valid token (401).',['SWG security','WT project_test'],[])
r('A','A05','HTTP','The current user can read their own profile and settings.',['SWG GET /user','WT user_show_test'],['GET /user'])
r('A','A06','HTTP','The current user can change their password only by giving the old one.',['SWG POST /user/password','WT user_change_password_test'],['POST /user/password'])
r('A','A07','HTTP','The current user can change general settings (name, timezone, language, week start, discoverability, reminders).',['SWG POST /user/settings/general'],['POST /user/settings/general'])
r('A','A08','HTTP','User search finds by username; by name or email only when that user allowed it.',['SWG GET /users'],['GET /users'])
r('A','A09','MAIL','Password reset: a token is requested by email and a new password is set with it; the token works once.',['SWG POST /user/password/token','SWG POST /user/password/reset','E2E user/password-reset','WT user_password_reset_test'],['POST /user/password/token','POST /user/password/reset'])
r('A','A10','MAIL','Email confirmation: with confirmation enabled a new user cannot log in until confirming; a token works once.',['SWG POST /user/confirm','E2E user/email-confirmation','WT user_confirm_email_test'],['POST /user/confirm'])
r('A','A11','MAIL','Account deletion is requested with the password, confirmed with an emailed token and can be cancelled.',['SWG /user/deletion/*'],['POST /user/deletion/request','POST /user/deletion/confirm','POST /user/deletion/cancel'])
r('A','A12','HTTP','TOTP two-factor: enroll, enable with a passcode, then login requires the passcode; disable with the password.',['SWG /user/settings/totp/*','WT user_totp_test'],['POST /user/settings/totp/enroll','POST /user/settings/totp/enable','POST /user/settings/totp/disable','GET /user/settings/totp','GET /user/settings/totp/qrcode'])
r('A','A13','HTTP','API tokens: a user creates scoped, expiring tokens, lists and deletes them; a token reaches only the routes in its scopes.',['SWG /tokens','SWG GET /routes','E2E user/api-tokens','WT api_tokens_test'],['GET /tokens','PUT /tokens','DELETE /tokens/{tokenID}','GET /routes'])
r('A','A14','HTTP','A user token can be renewed before it expires.',['SWG POST /user/token','WT token_test'],['POST /user/token'])
r('A','A15','HTTP','Teams: any user creates a team and becomes its admin member; teams list shows only teams the user belongs to.',['SWG /teams','E2E sharing/team'],['PUT /teams','GET /teams','GET /teams/{id}'])
r('A','A16','HTTP','Only team admins edit or delete a team and add or remove members; non-admin members are refused.',['DOC-RIGHTS team admins','E2E sharing/team'],['POST /teams/{id}','DELETE /teams/{id}','PUT /teams/{id}/members','DELETE /teams/{id}/members/{username}'])
r('A','A17','HTTP','A team admin toggles a member between admin and member.',['SWG POST /teams/{id}/members/{userID}/admin','DOC-RIGHTS'],['POST /teams/{id}/members/{userID}/admin'])
r('A','A18','HTTP','A member can leave a team unless they are its last member; removal revokes the access they had through the team.',['SWG DELETE /teams/{id}/members/{username}'],['DELETE /teams/{id}/members/{username}'])
r('A','A19','HTTP','Sharing a project with a user or team grants permission 0 read, 1 read and write, 2 admin.',['DOC-RIGHTS','SWG models.ProjectUser'],['PUT /projects/{id}/users','PUT /projects/{id}/teams'])
r('A','A20','HTTP','Only a project admin (or owner) manages user and team shares; read and write sharees cannot.',['DOC-RIGHTS','SWG /projects/{id}/users'],['PUT /projects/{id}/users','POST /projects/{projectID}/users/{userID}','DELETE /projects/{projectID}/users/{userID}','PUT /projects/{id}/teams','POST /projects/{projectID}/teams/{teamID}','DELETE /projects/{projectID}/teams/{teamID}','GET /projects/{id}/users','GET /projects/{id}/teams'])
r('A','A21','HTTP','Changing or deleting a share takes effect on the next request of the sharee (revocation).',['SWG DELETE /projects/{projectID}/users/{userID}','SWG DELETE /teams/{id}'],['POST /projects/{projectID}/users/{userID}','DELETE /projects/{projectID}/users/{userID}','DELETE /projects/{projectID}/teams/{teamID}'])
r('A','A22','HTTP','A read-only sharee can read the project and its tasks but cannot write them.',['DOC-RIGHTS','E2E project-view-list read only'],[])
r('A','A23','HTTP','A user without any share gets no data of another user\'s project, task, label, comment or filter (isolation).',['DOC-RIGHTS','WT project_test'],[])
r('A','A24','HTTP','Link shares: a project writer creates a link share with a permission and optional password; the hash yields a token that acts with that permission on that project only.',['SWG /projects/{project}/shares','SWG POST /shares/{share}/auth','E2E sharing/linkShare','WT link_sharing_test','WT link_sharing_auth_test'],['GET /projects/{project}/shares','PUT /projects/{project}/shares','GET /projects/{project}/shares/{share}','DELETE /projects/{project}/shares/{share}','POST /shares/{share}/auth'])
r('A','A25','HTTP','Users of a project are listed for assignment without email addresses.',['SWG GET /projects/{id}/projectusers'],['GET /projects/{id}/projectusers'])
r('A','A26','HTTP','Avatar provider is read and set; an uploaded avatar switches the provider to upload; any user avatar is served as an image.',['SWG /user/settings/avatar','SWG GET /{username}/avatar'],['GET /user/settings/avatar','POST /user/settings/avatar','PUT /user/settings/avatar/upload','GET /{username}/avatar'])
r('A','A27','MAIL','A user changes their email address with their password.',['SWG POST /user/settings/email'],['POST /user/settings/email'])
r('A','A28','HTTP','CalDAV tokens are generated (shown once), listed and deleted.',['SWG /user/settings/token/caldav'],['GET /user/settings/token/caldav','PUT /user/settings/token/caldav','DELETE /user/settings/token/caldav/{id}'])
r('A','A29','HTTP','A user requests and downloads a data export with their password.',['SWG /user/export*','WT user_export_*'],['POST /user/export/request','GET /user/export','POST /user/export/download'])
r('A','A30','EXTERNAL','Login with an OpenID Connect provider.',['SWG POST /auth/openid/{provider}/callback','E2E user/openid-login'],['POST /auth/openid/{provider}/callback'])
r('A','A31','HTTP','The instance lists the time zones it accepts.',['SWG GET /user/timezones'],['GET /user/timezones'])

# B. Projects
r('B','B01','HTTP','A user creates a project and becomes its owner; title is required; a reader gets it by id.',['SWG PUT /projects','SWG GET /projects/{id}','E2E project/project'],['PUT /projects','GET /projects/{id}'])
r('B','B02','HTTP','A project has an optional unique short identifier used to build task identifiers.',['SWG models.Project identifier','E2E task identifier'],['PUT /projects','POST /projects/{id}'])
r('B','B03','HTTP','A project can be renamed and its description, color and position changed by a writer.',['SWG POST /projects/{id}','E2E project rename'],['POST /projects/{id}'])
r('B','B04','HTTP','Deleting a project deletes it for everyone with access.',['SWG DELETE /projects/{id}','E2E project delete'],['DELETE /projects/{id}'])
r('B','B05','HTTP','Projects nest: a project may have a parent; creating a child needs write access to the parent; the parent can be cleared.',['SWG PUT /projects','E2E project/parent-project-clear'],['PUT /projects','POST /projects/{id}'])
r('B','B06','HTTP','A project can be archived and unarchived; archived projects are left out of the list unless asked for.',['SWG models.Project is_archived','SWG GET /projects is_archived','E2E project archive','WT archived_test'],['POST /projects/{id}','GET /projects'])
r('B','B07','HTTP','Content of an archived project cannot be changed.',['WT archived_test'],[])
r('B','B08','HTTP','The project list returns every project the user can reach (owned, shared to them or their teams), searchable and paginated, with each project\'s effective permission.',['SWG GET /projects','SWG models.Project max_permission'],['GET /projects'])
r('B','B09','HTTP','A project can be duplicated with its tasks, labels, assignees, comments, relations, kanban data and shares into a parent the user can write.',['SWG PUT /projects/{projectID}/duplicate'],['PUT /projects/{projectID}/duplicate'])
r('B','B10','HTTP','Each project has views (list, gantt, table, kanban); views can be created, read, updated and deleted by a project admin.',['SWG /projects/{project}/views'],['GET /projects/{project}/views','PUT /projects/{project}/views','GET /projects/{project}/views/{id}','POST /projects/{project}/views/{id}','DELETE /projects/{project}/views/{id}'])
r('B','B11','HTTP','Projects and tasks can be marked favorite per user.',['SWG is_favorite','E2E task favorites'],['POST /projects/{id}','POST /tasks/{id}'])
r('B','B12','HTTP','A project background image can be uploaded, read and removed.',['SWG /projects/{id}/background*'],['PUT /projects/{id}/backgrounds/upload','GET /projects/{id}/background','DELETE /projects/{id}/background'])
r('B','B13','EXTERNAL','A project background can be chosen from Unsplash.',['SWG /backgrounds/unsplash/*'],['GET /backgrounds/unsplash/search','GET /backgrounds/unsplash/image/{image}','GET /backgrounds/unsplash/image/{image}/thumb','POST /projects/{id}/backgrounds/unsplash'])
r('B','B14','HTTP','Project webhooks: a project admin registers a target URL with events and secret, lists, changes events and deletes them.',['SWG /projects/{id}/webhooks','DOC-WEBHOOKS'],['GET /projects/{id}/webhooks','PUT /projects/{id}/webhooks','POST /projects/{id}/webhooks/{webhookID}','DELETE /projects/{id}/webhooks/{webhookID}','GET /webhooks/events'])
r('B','B15','TIMED','A webhook target receives a signed POST when a subscribed event happens.',['DOC-WEBHOOKS'],[])

# C. Tasks
r('C','C01','HTTP','A writer creates a task in a project; title is required; the task gets a per-project index and identifier.',['SWG PUT /projects/{id}/tasks','SWG models.Task index'],['PUT /projects/{id}/tasks'])
r('C','C02','HTTP','A task is read by id with its assignees, labels, related tasks and attachments; expand adds comments and buckets.',['SWG GET /tasks/{id}'],['GET /tasks/{id}'])
r('C','C03','HTTP','A writer updates a task\'s title, description, done, priority, percent done, color, dates and repeat settings.',['SWG POST /tasks/{id}','E2E task'],['POST /tasks/{id}'])
r('C','C04','HTTP','Marking a task done records done_at; undoing clears it; done_at cannot be set by the client.',['SWG models.Task done_at'],['POST /tasks/{id}'])
r('C','C05','HTTP','A writer deletes a task.',['SWG DELETE /tasks/{id}','E2E task delete'],['DELETE /tasks/{id}'])
r('C','C06','HTTP','A task can be moved to another project the user can write.',['E2E task move','E2E drag-to-project'],['POST /tasks/{id}'])
r('C','C07','HTTP','Several users can be assigned; an assignee must have access to the project; bulk assign replaces the set.',['SWG /tasks/{taskID}/assignees*'],['GET /tasks/{taskID}/assignees','PUT /tasks/{taskID}/assignees','POST /tasks/{taskID}/assignees/bulk','DELETE /tasks/{taskID}/assignees/{userID}'])
r('C','C08','HTTP','Labels are per user: created, listed (own and those on reachable tasks), read, updated and deleted only by their creator.',['SWG /labels'],['GET /labels','PUT /labels','GET /labels/{id}','PUT /labels/{id}','DELETE /labels/{id}'])
r('C','C09','HTTP','A writer adds and removes labels on a task; bulk replaces the task\'s label set.',['SWG /tasks/{task}/labels','SWG POST /tasks/{taskID}/labels/bulk'],['GET /tasks/{task}/labels','PUT /tasks/{task}/labels','DELETE /tasks/{task}/labels/{label}','POST /tasks/{taskID}/labels/bulk'])
r('C','C10','HTTP','Comments: readers list and read, writers create; editing and deleting a comment is limited to its author.',['SWG /tasks/{taskID}/comments*','E2E task comment','WT task_comment_test'],['GET /tasks/{taskID}/comments','PUT /tasks/{taskID}/comments','GET /tasks/{taskID}/comments/{commentID}','POST /tasks/{taskID}/comments/{commentID}','DELETE /tasks/{taskID}/comments/{commentID}'])
r('C','C11','HTTP','Bulk update changes the listed fields of several tasks atomically; every task must be writable.',['SWG POST /tasks/bulk'],['POST /tasks/bulk'])
r('C','C12','HTTP','Attachments: writers upload one or more files, readers list and download, writers delete.',['SWG /tasks/{id}/attachments*','WT task_attachment_upload_test'],['GET /tasks/{id}/attachments','PUT /tasks/{id}/attachments','GET /tasks/{id}/attachments/{attachmentID}','DELETE /tasks/{id}/attachments/{attachmentID}'])
r('C','C13','HTTP','A task position is stored per view.',['SWG POST /tasks/{id}/position','SWG models.Task position'],['POST /tasks/{id}/position'])
r('C','C14','HTTP','Kanban: views with buckets hold tasks; buckets are created, renamed, limited and deleted (not the last one); tasks move between buckets of the same view.',['SWG /projects/{id}/views/{view}/buckets*','SWG POST .../buckets/{bucket}/tasks','E2E project-view-kanban'],['GET /projects/{id}/views/{view}/buckets','PUT /projects/{id}/views/{view}/buckets','POST /projects/{projectID}/views/{view}/buckets/{bucketID}','DELETE /projects/{projectID}/views/{view}/buckets/{bucketID}','POST /projects/{project}/views/{view}/buckets/{bucket}/tasks'])
r('C','C15','HTTP','A bucket limit refuses moving a task into a full bucket.',['SWG models.Bucket limit','E2E kanban limit'],[])
r('C','C16','HTTP','Moving a task into the done bucket marks it done; marking it done moves it into the done bucket.',['SWG models.ProjectView done_bucket_id'],[])
r('C','C17','HTTP','Unread status: a task is marked read for the current user.',['SWG POST /tasks/{projecttask}/read'],['POST /tasks/{projecttask}/read'])
r('C','C18','HTTP','Reactions on tasks and comments are added once per user and value, listed and removed.',['SWG /{kind}/{id}/reactions*'],['GET /{kind}/{id}/reactions','PUT /{kind}/{id}/reactions','POST /{kind}/{id}/reactions/delete'])
r('C','C19','HTTP','Subscriptions: a user subscribes to and unsubscribes from a project or task.',['SWG /subscriptions/{entity}/{entityID}'],['PUT /subscriptions/{entity}/{entityID}','DELETE /subscriptions/{entity}/{entityID}'])
r('C','C20','TIMED','Notifications are listed, marked read or unread individually or all at once.',['SWG /notifications*','E2E misc/notifications'],['GET /notifications','POST /notifications','POST /notifications/{id}'])
r('C','C21','HTTP','Priority, percent done and dates keep the values given; out-of-range values are refused or clamped as the source does.',['DOC-FILTERS priority 1-5, percentDone 0-100'],['POST /tasks/{id}','PUT /projects/{id}/tasks'])

# D. Relations
r('D','D01','HTTP','A writer of the base task relates it to another readable task with one of eleven kinds; tasks may be in different projects.',['SWG PUT /tasks/{taskID}/relations','DOC-REL'],['PUT /tasks/{taskID}/relations'])
r('D','D02','HTTP','Creating a relation also creates its inverse on the other task (subtask/parenttask, blocking/blocked, precedes/follows, duplicateof/duplicates, copiedfrom/copiedto, related/related).',['DOC-REL'],['PUT /tasks/{taskID}/relations','GET /tasks/{id}'])
r('D','D03','HTTP','Removing a relation removes the inverse too.',['DOC-REL','SWG DELETE relation'],['DELETE /tasks/{taskID}/relations/{relationKind}/{otherTaskID}'])
r('D','D04','HTTP','An unknown relation kind, a missing other task, a relation to itself, or a duplicate relation is refused.',['DOC-REL','DOC-ERRORS'],['PUT /tasks/{taskID}/relations'])
r('D','D05','HTTP','Deleting a task removes its relations from the other tasks (referential consistency).',['SWG DELETE /tasks/{id}'],['DELETE /tasks/{id}'])
r('D','D06','HTTP','A relation to a task the user cannot read is refused and never reveals that task.',['SWG PUT relations: read permission on the other task'],['PUT /tasks/{taskID}/relations'])

# E. Queries
r('E','E01','HTTP','Tasks of a project view and of all reachable projects are listed with page and per_page; totals are given in pagination headers.',['SWG GET /tasks','SWG GET /projects/{id}/views/{view}/tasks','E2E paginate > 50'],['GET /tasks','GET /projects/{id}/views/{view}/tasks'])
r('E','E02','HTTP','Text search s matches task titles.',['SWG GET /tasks s'],['GET /tasks','GET /projects/{id}/views/{view}/tasks'])
r('E','E03','HTTP','sort_by and order_by order results by one or more fields, ascending or descending.',['SWG GET /tasks sort_by order_by'],['GET /tasks','GET /projects/{id}/views/{view}/tasks'])
r('E','E04','HTTP','filter accepts the documented fields with =, !=, >, >=, <, <=, like, in, not in.',['DOC-FILTERS'],['GET /tasks','GET /projects/{id}/views/{view}/tasks'])
r('E','E05','HTTP','filter combines conditions with &&, || and parentheses.',['DOC-FILTERS'],['GET /tasks'])
r('E','E06','HTTP','filter on relations: assignees in users, labels in labels, project for saved filters.',['DOC-FILTERS'],['GET /tasks'])
r('E','E07','HTTP','Date math: now, anchors with ||, +/- units and rounding resolve relative dates, using filter_timezone.',['DOC-FILTERS date math'],['GET /tasks'])
r('E','E08','HTTP','filter_include_nulls includes tasks whose filtered field is unset.',['SWG filter_include_nulls'],['GET /tasks'])
r('E','E09','HTTP','A malformed filter is refused with a documented error.',['DOC-ERRORS'],['GET /tasks'])
r('E','E10','HTTP','Saved filters are created, read, updated and deleted by their owner and behave like a pseudo project of matching tasks.',['SWG /filters*','E2E saved-filter-favorite','E2E filter-autocomplete'],['PUT /filters','GET /filters/{id}','POST /filters/{id}','DELETE /filters/{id}'])
r('E','E11','HTTP','Results and totals never include tasks of projects the user cannot read.',['SWG GET /tasks: any project the user has access to'],['GET /tasks'])
r('E','E12','HTTP','Project, label and team lists accept s, page and per_page.',['SWG GET /projects','SWG GET /labels','SWG GET /teams'],['GET /projects','GET /labels','GET /teams'])
r('E','E13','HTTP','A view\'s own filter restricts the tasks it returns.',['SWG models.ProjectView filter'],['GET /projects/{id}/views/{view}/tasks'])

# F. Temporal
r('F','F01','HTTP','A task with repeat_after, when marked done, stays undone and moves due date and reminders forward by that amount.',['SWG models.Task repeat_after'],['POST /tasks/{id}'])
r('F','F02','HTTP','repeat_mode 1 repeats monthly ignoring repeat_after; repeat_mode from current date repeats from the completion time.',['SWG models.Task repeat_mode'],['POST /tasks/{id}'])
r('F','F03','HTTP','Reminders are absolute or relative to due, start or end date by a signed period; relative reminders follow when that date changes.',['SWG models.TaskReminder','E2E task reminders'],['POST /tasks/{id}'])
r('F','F04','TIMED','Email reminders and overdue reminders are sent at their time when enabled.',['SWG v1.UserSettings email_reminders_enabled'],[])
r('F','F05','HTTP','Start, end and due dates are stored as given; date ranges with end before start are handled as the source does.',['SWG models.Task'],['POST /tasks/{id}'])

# G. Interface (browser)
r('G','G01','BROWSER','Register, log in and log out through the UI.',['E2E user/login','E2E user/registration','E2E user/logout'])
r('G','G02','BROWSER','Create, rename, archive and delete a project through the UI.',['E2E project/project'])
r('G','G03','BROWSER','Create a task, mark it done, set priority, due date, assignee and label through the UI.',['E2E task/task'])
r('G','G04','BROWSER','List view shows a project\'s tasks and paginates over 50.',['E2E project-view-list'])
r('G','G05','BROWSER','Kanban view shows buckets and moves tasks between them.',['E2E project-view-kanban'])
r('G','G06','BROWSER','Filter tasks through the UI and keep the filter after reload.',['E2E filter-persistence','E2E filter-autocomplete'])
r('G','G07','BROWSER','Create a team, add a member and share a project with it through the UI.',['E2E sharing/team'])
r('G','G08','BROWSER','A read-only sharee sees no editing controls.',['E2E project-view-list read only'])
r('G','G09','BROWSER','Comment on a task through the UI.',['E2E task comment'])

# Other
r('O','O01','HTTP','Instance information (version, enabled features) is public.',['SWG GET /info'],['GET /info'])
r('O','O02','HTTP','Data import from a Vikunja export file or a TickTick backup, and the import status per user.',['SWG /migration/vikunja-file/*','SWG /migration/ticktick/*'],['POST /migration/vikunja-file/migrate','GET /migration/vikunja-file/status','POST /migration/ticktick/migrate','GET /migration/ticktick/status'])
r('O','O03','EXTERNAL','Migration from Todoist, Trello and Microsoft To Do; their status reads stay local.',['SWG /migration/*'],['GET /migration/todoist/auth','POST /migration/todoist/migrate','GET /migration/todoist/status','GET /migration/trello/auth','POST /migration/trello/migrate','GET /migration/trello/status','GET /migration/microsoft-todo/auth','POST /migration/microsoft-todo/migrate','GET /migration/microsoft-todo/status'])
r('O','O04','HTTP','A testing endpoint, enabled by configuration and guarded by a secret, replaces a table\'s content.',['SWG PATCH /test/{table}'],['PATCH /test/{table}'])
r('O','O05','HTTP','Errors carry a numeric code and message as documented.',['DOC-ERRORS'],[])
r('O','O06','HTTP','CalDAV access with a CalDAV token (outside the swagger).',['DOC-CALDAV'],[])

out = sys.argv[1]
json.dump(R, open(f'{out}/requirements.json', 'w'), indent=1)
with open(f'{out}/REQUIREMENTS.md', 'w') as f:
    from collections import Counter
    c = Counter(x['kind'] for x in R)
    f.write('# S33 functional requirements (generated by tools/requirements.py)\n\n')
    f.write(f'{len(R)} requirements. By evaluation kind: ' + ', '.join(f'{k} {v}' for k, v in sorted(c.items())) + '.\n\n')
    f.write('| Id | Kind | Requirement | Sources |\n|---|---|---|---|\n')
    for x in R:
        f.write(f"| {x['id']} | {x['kind']} | {x['statement']} | {'; '.join(x['sources'])} |\n")
print(len(R))
