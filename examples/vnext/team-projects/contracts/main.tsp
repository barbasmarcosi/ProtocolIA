import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// S33-R (roadmap F4.A): a collaborative project and task application derived
// from the requirements fixed in S33 (docs/vnext/s33r/ACCEPTANCE.md). It is a
// contract of its own, written with the general F2 primitives; it is not the
// S33 contract, it does not reproduce Vikunja's wire, and S33's results stay
// as they were. People sign up and sign in by username. Anyone founds teams
// and adds members or team admins. A project's owner shares it with people
// or teams at read, write or admin level; projects nest, and access flows
// down the tree. Tasks live in a project, comments on a task, and directed
// relations between tasks keep their inverse.
@service(#{ title: "Team Projects" })
namespace TeamProjects {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  // R01: accounts.
  @entity @account("username", "people.self,projects.read,projects.write", "Bearer")
  model Person {
    @publicIdentity @unique @minLength(3) @maxLength(30) @pattern("^[a-z0-9_.-]+$") username: string;
    @unique @minLength(5) @maxLength(120) email: string;
  }
  model SignUp {
    @minLength(3) @maxLength(30) @pattern("^[a-z0-9_.-]+$") username: string;
    @minLength(5) @maxLength(120) email: string;
    @password @minLength(8) @maxLength(64) password: string;
  }
  model SignedUp { username: string; email: string; token: string; }
  model SignIn { @minLength(3) @maxLength(30) username: string; @password password: string; }
  model Me { username: string; email: string; token: string; }
  @route("/api/people") @post @behavior("create", "Person") @issueToken("token") @capability("public")
  op signUp(@body input: SignUp): { @statusCode _: 201; @body person: SignedUp; } | Invalid | Conflict;
  @route("/api/session") @post @behavior("login", "Person") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Me | Invalid | Unauthorized;
  @route("/api/me") @get @behavior("currentAccount", "Person") @issueToken("token") @capability("people.self")
  op me(): Me | Unauthorized;

  // R02: teams. The founder owns the team; members are read, team admins admin.
  enum TeamLevel { member: "read", admin: "admin" }
  @entity @view("Equipos")
  model Team {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) founder: string;
    @minLength(1) @maxLength(80) name: string;
  }
  model TeamInput { @minLength(1) @maxLength(80) name: string; }
  model TeamPage { items: Team[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/teams") @post @behavior("create", "Team") @capability("projects.write")
  op createTeam(@body input: TeamInput): { @statusCode _: 201; @body team: Team; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/teams/{id}") @get @behavior("get", "Team") @capability("projects.read")
  op getTeam(@path id: int32): Team | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/teams") @get @behavior("listPage", "Team") @capability("projects.read")
  op listTeams(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TeamPage | Invalid | Unauthorized | Forbidden;
  @route("/api/teams/{id}") @put @behavior("patchFields", "Team") @editFields("name") @capability("projects.write")
  op renameTeam(@path id: int32, @body input: TeamInput): Team | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/teams/{id}") @delete @behavior("delete", "Team") @capability("projects.write")
  op deleteTeam(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("team", "person", "level", "leave") @uniqueTogether("team,person") @view("Miembros")
  model TeamMember {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Team", "cascade") team: int32;
    @reference("Person", "cascade") @minLength(3) @maxLength(30) person: string;
    level: TeamLevel;
  }
  model TeamMemberInput { team: int32; @minLength(3) @maxLength(30) person: string; level: TeamLevel; }
  model TeamMemberChange { level: TeamLevel; }
  model TeamMemberPage { items: TeamMember[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/team-members") @post @behavior("create", "TeamMember") @capability("projects.write")
  op addTeamMember(@body input: TeamMemberInput): { @statusCode _: 201; @body member: TeamMember; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/team-members/{id}") @get @behavior("get", "TeamMember") @capability("projects.read")
  op getTeamMember(@path id: int32): TeamMember | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/team-members") @get @behavior("listPage", "TeamMember") @capability("projects.read")
  op listTeamMembers(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TeamMemberPage | Invalid | Unauthorized | Forbidden;
  @route("/api/team-members/{id}") @put @behavior("patchFields", "TeamMember") @editFields("level") @capability("projects.write")
  op changeTeamMember(@path id: int32, @body input: TeamMemberChange): TeamMember | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/team-members/{id}") @delete @behavior("delete", "TeamMember") @capability("projects.write")
  op removeTeamMember(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // R03/R04: projects, nested, shared with people and teams.
  enum ProjectLevel { read: "read", write: "write", admin: "admin" }
  @entity @accessVia("parent") @view("Proyectos")
  model Project {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) owner: string;
    @reference("Project", "cascade", "write") parent?: int32 | null;
    @minLength(1) @maxLength(120) title: string;
    @maxLength(1000) description?: string | null;
    @writeLock archived?: boolean = false;
    @callerLevel level: ProjectLevel;
  }
  model ProjectInput { parent?: int32 | null; @minLength(1) @maxLength(120) title: string; @maxLength(1000) description?: string | null; }
  model ProjectChange { parent?: int32 | null; @minLength(1) @maxLength(120) title?: string; @maxLength(1000) description?: string | null; }
  model ProjectArchive { archived: boolean; }
  model ProjectPage { items: Project[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/projects") @post @behavior("create", "Project") @capability("projects.write")
  op createProject(@body input: ProjectInput): { @statusCode _: 201; @body project: Project; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/projects/{id}") @get @behavior("get", "Project") @capability("projects.read")
  op getProject(@path id: int32): Project | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/projects/all") @get @behavior("listPage", "Project") @capability("projects.read")
  op listAllProjects(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ProjectPage | Invalid | Unauthorized | Forbidden;
  @route("/api/projects") @get @behavior("queryPage", "Project") @queryOrder("title", "asc") @capability("projects.read")
  op listProjects(
    @query @queryFilter("title", "contains") @minLength(1) @maxLength(60) q?: string,
    @query @queryFilter("archived", "eq") archived?: boolean,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): ProjectPage | Invalid | Unauthorized | Forbidden;
  @route("/api/projects/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Project") @editFields("parent,title,description") @capability("projects.write")
  op changeProject(@path id: int32, @body input: ProjectChange): Project | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/projects/{id}/archived") @put @behavior("patchFields", "Project") @editFields("archived") @capability("projects.write")
  op archiveProject(@path id: int32, @body input: ProjectArchive): Project | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/projects/{id}") @delete @behavior("delete", "Project") @capability("projects.write")
  op deleteProject(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("project", "person", "level") @uniqueTogether("project,person") @view("Compartido con personas")
  model ProjectShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Project", "cascade") project: int32;
    @reference("Person", "cascade") @minLength(3) @maxLength(30) person: string;
    level: ProjectLevel;
  }
  model ProjectShareInput { project: int32; @minLength(3) @maxLength(30) person: string; level: ProjectLevel; }
  model ShareChange { level: ProjectLevel; }
  model ProjectSharePage { items: ProjectShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/project-shares") @post @behavior("create", "ProjectShare") @capability("projects.write")
  op shareProject(@body input: ProjectShareInput): { @statusCode _: 201; @body share: ProjectShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/project-shares/{id}") @get @behavior("get", "ProjectShare") @capability("projects.read")
  op getProjectShare(@path id: int32): ProjectShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/project-shares") @get @behavior("listPage", "ProjectShare") @capability("projects.read")
  op listProjectShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ProjectSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/project-shares/{id}") @put @behavior("patchFields", "ProjectShare") @editFields("level") @capability("projects.write")
  op changeProjectShare(@path id: int32, @body input: ShareChange): ProjectShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/project-shares/{id}") @delete @behavior("delete", "ProjectShare") @capability("projects.write")
  op revokeProjectShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("project", "team", "level") @uniqueTogether("project,team") @view("Compartido con equipos")
  model ProjectTeamShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Project", "cascade") project: int32;
    @reference("Team", "cascade", "read") team: int32;
    level: ProjectLevel;
  }
  model ProjectTeamShareInput { project: int32; team: int32; level: ProjectLevel; }
  model ProjectTeamSharePage { items: ProjectTeamShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/project-team-shares") @post @behavior("create", "ProjectTeamShare") @capability("projects.write")
  op shareProjectWithTeam(@body input: ProjectTeamShareInput): { @statusCode _: 201; @body share: ProjectTeamShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/project-team-shares/{id}") @get @behavior("get", "ProjectTeamShare") @capability("projects.read")
  op getProjectTeamShare(@path id: int32): ProjectTeamShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/project-team-shares") @get @behavior("listPage", "ProjectTeamShare") @capability("projects.read")
  op listProjectTeamShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ProjectTeamSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/project-team-shares/{id}") @put @behavior("patchFields", "ProjectTeamShare") @editFields("level") @capability("projects.write")
  op changeProjectTeamShare(@path id: int32, @body input: ShareChange): ProjectTeamShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/project-team-shares/{id}") @delete @behavior("delete", "ProjectTeamShare") @capability("projects.write")
  op revokeProjectTeamShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // R05: tasks in a project.
  @entity @accessVia("project") @view("Tareas")
  model Task {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Project", "cascade", "write") project: int32;
    @minLength(1) @maxLength(250) title: string;
    @maxLength(4000) description?: string | null;
    done: boolean;
    @minValue(1) @maxValue(5) priority: int32;
    @minValue(0) @maxValue(100) percentDone: int32;
    startDate?: utcDateTime | null;
    dueDate?: utcDateTime | null;
    endDate?: utcDateTime | null;
    @stampedWhen("done") doneAt?: utcDateTime | null;
    @maxItems(20) @distinctItems @referenceList("Person", "username", "existing") @principalAccess("read") assignees?: Username[];
    @callerLevel level: ProjectLevel;
  }
  @minLength(3) @maxLength(30) @pattern("^[a-z0-9_.-]+$") scalar Username extends string;
  model TaskInput {
    project: int32;
    @minLength(1) @maxLength(250) title: string;
    @maxLength(4000) description?: string | null;
    done: boolean;
    @minValue(1) @maxValue(5) priority: int32;
    @minValue(0) @maxValue(100) percentDone: int32;
    startDate?: utcDateTime | null;
    dueDate?: utcDateTime | null;
    endDate?: utcDateTime | null;
  }
  model TaskChange {
    project?: int32;
    @minLength(1) @maxLength(250) title?: string;
    @maxLength(4000) description?: string | null;
    done?: boolean;
    @minValue(1) @maxValue(5) priority?: int32;
    @minValue(0) @maxValue(100) percentDone?: int32;
    startDate?: utcDateTime | null;
    dueDate?: utcDateTime | null;
    endDate?: utcDateTime | null;
  }
  model TaskPage { items: Task[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/tasks") @post @behavior("create", "Task") @capability("projects.write")
  op createTask(@body input: TaskInput): { @statusCode _: 201; @body task: Task; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/tasks/{id}") @get @behavior("get", "Task") @capability("projects.read")
  op getTask(@path id: int32): Task | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tasks/all") @get @behavior("listPage", "Task") @capability("projects.read")
  op listAllTasks(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TaskPage | Invalid | Unauthorized | Forbidden;
  @route("/api/tasks/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Task") @editFields("project,title,description,done,priority,percentDone,startDate,dueDate,endDate") @capability("projects.write")
  op changeTask(@path id: int32, @body input: TaskChange): Task | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tasks/{id}") @delete @behavior("delete", "Task") @capability("projects.write")
  op deleteTask(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // R06: the people a task is assigned to, replaced as a whole; each must read the task.
  model TaskAssignees { @maxItems(20) assignees: Username[]; }
  @route("/api/tasks/{id}/assignees") @put @behavior("patchFields", "Task") @editFields("assignees") @capability("projects.write")
  op assignTask(@path id: int32, @body input: TaskAssignees): Task | Missing | Invalid | Unauthorized | Forbidden;

  // R09: several tasks changed in one request, all or none.
  model TaskBatchChange { @minItems(1) @maxItems(50) ids: int32[]; changes: TaskChange; }
  model Tasks { items: Task[]; }
  @route("/api/tasks/batch") @post @behavior("batch", "Task") @batchOf("changeTask") @capability("projects.write")
  op changeTasks(@body input: TaskBatchChange): Tasks | Missing | Invalid | Unauthorized | Forbidden | Conflict;

  // R08: tasks of every readable project, searched, filtered and ordered.
  @route("/api/tasks") @get @behavior("queryPage", "Task") @queryOrder("id", "asc") @capability("projects.read")
  op searchTasks(
    @query @queryFilter("title", "contains", "text") @minLength(1) @maxLength(60) q?: string,
    @query @queryFilter("description", "contains", "text") @minLength(1) @maxLength(60) inDescription?: string,
    @query @queryFilter("project", "eq") project?: int32,
    @query @queryFilter("done", "eq") done?: boolean,
    @query @queryFilter("priority", "in") priorities?: int32[],
    @query @queryFilter("dueDate", "lte", "due") dueBefore?: utcDateTime,
    @query @queryFilter("dueDate", "isNull", "due") dueUnset?: boolean,
    @query @queryFilter("assignees", "has") @minLength(3) @maxLength(30) assignee?: string,
    @query @querySort("title,priority,dueDate,done,percentDone") sort?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): TaskPage | Invalid | Unauthorized | Forbidden;

  // R06: comments; anyone who reads the task reads them, writers add them,
  // only the author changes or removes one.
  @entity @accessVia("task") @view("Comentarios")
  model Comment {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) author: string;
    @reference("Task", "cascade", "write") task: int32;
    @minLength(1) @maxLength(4000) text: string;
  }
  model CommentInput { task: int32; @minLength(1) @maxLength(4000) text: string; }
  model CommentChange { @minLength(1) @maxLength(4000) text: string; }
  model CommentPage { items: Comment[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/comments") @post @behavior("create", "Comment") @capability("projects.write")
  op addComment(@body input: CommentInput): { @statusCode _: 201; @body comment: Comment; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/comments/{id}") @get @behavior("get", "Comment") @capability("projects.read")
  op getComment(@path id: int32): Comment | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/comments/all") @get @behavior("listPage", "Comment") @capability("projects.read")
  op listAllComments(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CommentPage | Invalid | Unauthorized | Forbidden;
  @route("/api/comments") @get @behavior("queryPage", "Comment") @queryOrder("id", "asc") @capability("projects.read")
  op listComments(
    @query @queryFilter("task", "eq") task?: int32,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): CommentPage | Invalid | Unauthorized | Forbidden;
  @route("/api/comments/{id}") @put @behavior("patchFields", "Comment") @editFields("text") @capability("projects.write")
  op editComment(@path id: int32, @body input: CommentChange): Comment | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/comments/{id}") @delete @behavior("delete", "Comment") @capability("projects.write")
  op deleteComment(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // R07: directed relations between tasks, each kept with its inverse.
  enum RelationKind { blocking: "blocking", blocked: "blocked", precedes: "precedes", follows: "follows", related: "related" }
  @entity @accessVia("source") @inverseLink("source", "target", "kind", "blocking:blocked,precedes:follows,related:related")
  @uniqueTogether("source,target,kind") @view("Relaciones")
  model TaskRelation {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Task", "cascade", "write") source: int32;
    @reference("Task", "cascade", "read") target: int32;
    kind: RelationKind;
  }
  model TaskRelationInput { source: int32; target: int32; kind: RelationKind; }
  model TaskRelationPage { items: TaskRelation[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/task-relations") @post @behavior("create", "TaskRelation") @capability("projects.write")
  op relateTasks(@body input: TaskRelationInput): { @statusCode _: 201; @body relation: TaskRelation; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/task-relations/{id}") @get @behavior("get", "TaskRelation") @capability("projects.read")
  op getTaskRelation(@path id: int32): TaskRelation | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/task-relations/all") @get @behavior("listPage", "TaskRelation") @capability("projects.read")
  op listAllTaskRelations(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TaskRelationPage | Invalid | Unauthorized | Forbidden;
  @route("/api/task-relations") @get @behavior("queryPage", "TaskRelation") @queryOrder("id", "asc") @capability("projects.read")
  op listTaskRelations(
    @query @queryFilter("source", "eq") source?: int32,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): TaskRelationPage | Invalid | Unauthorized | Forbidden;
  @route("/api/task-relations/{id}") @delete @behavior("delete", "TaskRelation") @capability("projects.write")
  op unrelateTasks(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Project") @capability("public")
  op health(): Health;
}
