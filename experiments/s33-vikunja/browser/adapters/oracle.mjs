// Locator binding for the original Vikunja web UI (S33 oracle).
// Selectors are taken from the original's own e2e suite (frontend/tests/e2e) where it has one.
// The adapter only drives the UI: no API calls, no assertions beyond waiting for the UI to settle.

export function makeAdapter(page, base, NotAvailable) {
  const go = async path => { await page.goto(base + path); await page.waitForLoadState('networkidle'); };
  const ok = async () => { await page.locator('.global-notification').filter({hasText: 'Success'}).first().waitFor({timeout: 8000}).catch(() => {}); await page.waitForLoadState('networkidle'); };
  const projectMenu = async (pid, link) => {
    await go(`/projects/${pid}`);
    await page.locator('.project-title-dropdown .project-title-button').first().click();
    await page.getByRole('link', {name: new RegExp(`^${link}$`, 'i')}).click();
  };
  const viewTab = async (pid, name) => {
    await go(`/projects/${pid}`);
    await page.locator('.switch-view a, .switch-view .switch-view-button').filter({hasText: name}).first().click();
    await page.waitForLoadState('networkidle');
  };
  const listTitles = async () => {
    await page.locator('.tasks .task, .tasks .single-task').first().waitFor({timeout: 8000}).catch(() => {});
    return (await page.locator('.tasks .tasktext a.task-link').allInnerTexts()).map(s => s.trim()).filter(Boolean);
  };

  return {
    async register(username, email, password) {
      await go('/register');
      await page.locator('#username').fill(username);
      await page.locator('#email').fill(email);
      await page.locator('#password').fill(password);
      await page.locator('#register-submit').click();
      await page.waitForURL(u => !String(u).includes('/register'), {timeout: 15000});
      await page.waitForLoadState('networkidle');
    },
    async login(username, password) {
      await go('/login');
      await page.locator('input[id=username]').fill(username);
      await page.locator('input[id=password]').fill(password);
      await page.locator('.button').filter({hasText: 'Login'}).click();
      await page.waitForURL(u => !String(u).includes('/login'), {timeout: 15000});
      await page.waitForLoadState('networkidle');
    },
    async logout() {
      await page.locator('.navbar .username-dropdown-trigger').click();
      await page.locator('.dropdown-item').filter({hasText: 'Logout'}).click();
      await page.waitForURL(/login/, {timeout: 15000});
    },
    async isLoggedOut() {
      await go('/');
      return /\/login/.test(page.url());
    },
    async createProject(title) {
      await go('/projects/new');
      await page.locator('input[name=projectTitle]').fill(title);
      await page.locator('.button').filter({hasText: 'Create'}).click();
      await page.waitForURL(/\/projects\/\d+\/\d+/, {timeout: 15000});
      await page.waitForLoadState('networkidle');
    },
    async renameProject(pid, title) {
      await projectMenu(pid, 'edit');
      await page.waitForLoadState('networkidle');
      const input = page.locator('input#title');
      await page.waitForFunction(() => (document.querySelector('input#title') || {}).value, null, {timeout: 10000});
      await input.fill(title);
      await page.locator('footer.card-footer .button').filter({hasText: /^Save$/}).click();
      await ok();
    },
    async archiveProject(pid) {
      await projectMenu(pid, 'archive');
      await page.getByRole('button', {name: /do it/i}).click();
      await ok();
    },
    async unarchiveProject(pid) {
      await projectMenu(pid, 'un-archive');
      await page.getByRole('button', {name: /do it/i}).click();
      await ok();
    },
    async deleteProject(pid) {
      await projectMenu(pid, 'delete');
      await page.getByRole('button', {name: /do it/i}).click();
      await ok();
    },
    async addTask(pid, title) {
      await viewTab(pid, 'List');
      const box = page.locator('.task-add textarea').first();
      await box.fill(title);
      await box.press('Enter');
      await page.locator('.tasks').filter({hasText: title}).first().waitFor({timeout: 10000});
      await page.waitForLoadState('networkidle');
    },
    async openTask(tid) {
      await go(`/tasks/${tid}`);
      await page.locator('.task-view').first().waitFor();
    },
    async setPriority(level) {
      const names = {1: 'Low', 2: 'Medium', 3: 'High', 4: 'Urgent', 5: 'DO NOW'};
      await page.locator('.task-view .action-buttons .button').filter({hasText: 'Set Priority'}).click();
      await page.locator('.task-view .columns.details .column').filter({hasText: 'Priority'}).locator('.select select').selectOption(names[level]);
      await ok();
    },
    async setDueDateTomorrow() {
      await page.locator('.task-view .action-buttons .button').filter({hasText: 'Set Due Date'}).click();
      await page.locator('.task-view .columns.details .column').filter({hasText: 'Due Date'}).locator('.date-input .datepicker .show').click();
      await page.locator('.datepicker .datepicker-popup button').filter({hasText: 'Tomorrow'}).click();
      await page.locator('.datepicker-popup .datepicker__close-button').filter({hasText: 'Confirm'}).click();
      await ok();
    },
    async addNewLabel(title) {
      await page.locator('.task-view .action-buttons .button').filter({hasText: 'Add Labels'}).click();
      await page.locator('.task-view .details.labels-list .multiselect input').fill(title);
      const res = page.locator('.task-view .details.labels-list .multiselect .search-results');
      await res.waitFor({state: 'visible'});
      await res.locator('> *').first().click();
      await ok();
    },
    async assign(username) {
      await page.locator('.task-view .action-buttons .button').filter({hasText: 'Assign to User'}).click();
      const input = page.locator('.task-view .column.assignees .multiselect input');
      await input.pressSequentially(username, {delay: 20});
      const res = page.locator('.task-view .column.assignees .multiselect .search-results');
      await res.waitFor({state: 'visible'});
      await res.locator('> *').filter({hasText: username}).first().click();
      await ok();
    },
    async markDone() {
      await page.locator('.task-view .action-buttons .button').filter({hasText: 'Mark task done!'}).click();
      await page.locator('.task-view .heading .is-done').waitFor();
      await page.waitForLoadState('networkidle');
    },
    async listTaskTitles(pid) {
      await viewTab(pid, 'List');
      return listTitles();
    },
    async nextPage() {
      await page.locator('.card-content .pagination .pagination-link').filter({hasText: '2'}).click();
      await page.waitForURL(/[?&]page=2/);
      await page.waitForLoadState('networkidle');
      return listTitles();
    },
    async kanbanBuckets(pid) {
      await viewTab(pid, 'Kanban');
      await page.locator('.kanban .bucket .title').first().waitFor();
      return (await page.locator('.kanban .bucket:not(.new-bucket) .bucket-header .title').allInnerTexts()).map(s => s.trim());
    },
    async kanbanMove(pid, taskTitle, bucketTitle) {
      const src = page.locator('.kanban .bucket .tasks .task').filter({hasText: taskTitle}).first();
      const dst = page.locator('.kanban .bucket').filter({has: page.locator('.bucket-header .title', {hasText: bucketTitle})}).locator('.tasks');
      await src.dragTo(dst);
      await page.waitForTimeout(1500);
      await page.waitForLoadState('networkidle');
    },
    async filterList(pid, expr) {
      await viewTab(pid, 'List');
      await page.locator('.filter-container button').filter({hasText: 'Filters'}).click();
      await page.locator('.filter-popup .filter-input .ProseMirror').fill(expr);
      await page.locator('.filter-popup button').filter({hasText: 'Show results'}).click();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(800);
      return listTitles();
    },
    async reloadTitles() {
      await page.reload();
      await page.waitForLoadState('networkidle');
      return listTitles();
    },
    async createTeam(name) {
      await go('/teams');
      await page.locator('a.button').filter({hasText: 'Create a team'}).click();
      await page.locator('input.input').fill(name);
      await page.locator('.button').filter({hasText: 'Create'}).click();
      await page.waitForURL(/\/teams\/\d+\/edit/, {timeout: 15000});
      await page.waitForLoadState('networkidle');
    },
    async addTeamMember(tid, username) {
      await go(`/teams/${tid}/edit`);
      const card = page.locator('.card').filter({hasText: 'Team Members'});
      await card.locator('.card-content .multiselect .input-wrapper input').pressSequentially(username, {delay: 20});
      const res = card.locator('.card-content .multiselect .search-results');
      await res.waitFor({state: 'visible'});
      await res.locator('> *').filter({hasText: username}).first().click();
      await card.locator('.card-content .button').filter({hasText: 'Add to team'}).click();
      await ok();
    },
    async shareProjectWithTeam(pid, team) {
      await go(`/projects/${pid}/settings/share`);
      const card = page.locator('.p-4 > div').filter({has: page.locator('p.has-text-weight-bold', {hasText: 'Shared with these teams'})});
      await card.getByRole('textbox').first().pressSequentially(team, {delay: 20});
      const res = card.locator('.multiselect .search-results');
      await res.waitFor({state: 'visible'});
      await res.locator('> *').filter({hasText: team}).first().click();
      await card.getByRole('button', {name: 'Share'}).first().click();
      await ok();
    },
    async canAddTask(pid) {
      await viewTab(pid, 'List');
      await page.waitForTimeout(500);
      return (await page.locator('.task-add textarea, input.input[placeholder="Add a task…"]').count()) > 0;
    },
    async canEditTask(tid) {
      await go(`/tasks/${tid}`);
      await page.locator('.task-view').first().waitFor();
      await page.waitForTimeout(500);
      return (await page.locator('.task-view .action-buttons .button').filter({hasText: /Mark task done!|Set Priority|Delete/}).count()) > 0;
    },
    async comment(text) {
      const ed = page.locator('.task-view .comments .media.comment .tiptap__editor .tiptap.ProseMirror').last();
      await ed.click();
      await ed.fill(text);
      await page.locator('.task-view .comments .button').filter({hasText: 'Comment'}).click();
      await ok();
    },
  };
}
