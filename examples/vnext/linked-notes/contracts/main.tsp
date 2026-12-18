import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 witness of links kept together with their inverse (a shared knowledge
// base, a domain outside the known evaluation systems). Writers keep
// notebooks and share them at read, write or admin level; notes belong to a
// notebook. A note may cite, replace or relate to another note: adding
// "A cites B" also adds "B is cited by A", removing either removes both, and
// removing a note removes its links and their inverses. Linking needs write
// on the note linked from and read on the note linked to; a note never links
// to itself and each link exists once. An editor holds admin everywhere.
@service(#{ title: "Linked Notes" })
namespace LinkedNotes {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum WriterRole { writer: "writer", editor: "editor" }
  @entity @account("email", "writers.self,notes.read,notes.write,notes.edit", "Bearer", "generated")
  @accountRoles("role", "writer", "writer=writers.self,notes.read,notes.write;editor=writers.self,notes.read,notes.write,notes.edit", "editor")
  model Writer {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: WriterRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: WriterRole; }
  @route("/api/writers") @post @behavior("create", "Writer") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/writers/session") @post @behavior("login", "Writer") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/writers/me") @get @behavior("currentAccount", "Writer") @capability("writers.self")
  op me(): Me | Unauthorized;

  enum NotebookLevel { read: "read", write: "write", admin: "admin" }

  @entity @view("Cuadernos")
  model Notebook {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("notes.edit") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model NotebookInput { @minLength(1) @maxLength(80) title: string; }
  model NotebookPage { items: Notebook[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/notebooks") @post @behavior("create", "Notebook") @capability("notes.write")
  op openNotebook(@body input: NotebookInput): { @statusCode _: 201; @body notebook: Notebook; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/notebooks/{id}") @get @behavior("get", "Notebook") @capability("notes.read")
  op getNotebook(@path id: int32): Notebook | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/notebooks") @get @behavior("listPage", "Notebook") @capability("notes.read")
  op listNotebooks(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): NotebookPage | Invalid | Unauthorized | Forbidden;
  @route("/api/notebooks/{id}") @delete @behavior("delete", "Notebook") @capability("notes.write")
  op closeNotebook(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("notebook", "writer", "level") @uniqueTogether("notebook,writer")
  model NotebookShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Notebook", "cascade") notebook: int32;
    @reference("Writer", "cascade") @minLength(36) @maxLength(36) writer: string;
    level: NotebookLevel;
  }
  model NotebookShareInput { notebook: int32; @minLength(36) @maxLength(36) writer: string; level: NotebookLevel; }
  model NotebookSharePage { items: NotebookShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/notebook-shares") @post @behavior("create", "NotebookShare") @capability("notes.write")
  op shareNotebook(@body input: NotebookShareInput): { @statusCode _: 201; @body share: NotebookShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/notebook-shares/{id}") @get @behavior("get", "NotebookShare") @capability("notes.read")
  op getNotebookShare(@path id: int32): NotebookShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/notebook-shares") @get @behavior("listPage", "NotebookShare") @capability("notes.read")
  op listNotebookShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): NotebookSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/notebook-shares/{id}") @delete @behavior("delete", "NotebookShare") @capability("notes.write")
  op revokeNotebookShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessVia("notebook") @view("Notas")
  model Note {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Notebook", "cascade", "write") notebook: int32;
    @minLength(1) @maxLength(120) title: string;
  }
  model NoteInput { notebook: int32; @minLength(1) @maxLength(120) title: string; }
  model NotePage { items: Note[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/notes") @post @behavior("create", "Note") @capability("notes.write")
  op writeNote(@body input: NoteInput): { @statusCode _: 201; @body note: Note; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/notes/{id}") @get @behavior("get", "Note") @capability("notes.read")
  op getNote(@path id: int32): Note | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/notes") @get @behavior("listPage", "Note") @capability("notes.read")
  op listNotes(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): NotePage | Invalid | Unauthorized | Forbidden;
  @route("/api/notes/{id}") @delete @behavior("delete", "Note") @capability("notes.write")
  op dropNote(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  enum LinkKind { cites: "cites", citedBy: "cited_by", replaces: "replaces", replacedBy: "replaced_by", related: "related" }
  @entity @accessVia("source") @inverseLink("source", "target", "kind", "cites:cited_by,replaces:replaced_by,related:related")
  @uniqueTogether("source,target,kind") @view("Enlaces")
  model NoteLink {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Note", "cascade", "write") source: int32;
    @reference("Note", "cascade", "read") target: int32;
    kind: LinkKind;
  }
  model NoteLinkInput { source: int32; target: int32; kind: LinkKind; }
  model NoteLinkPage { items: NoteLink[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/note-links") @post @behavior("create", "NoteLink") @capability("notes.write")
  op linkNotes(@body input: NoteLinkInput): { @statusCode _: 201; @body link: NoteLink; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/note-links/{id}") @get @behavior("get", "NoteLink") @capability("notes.read")
  op getNoteLink(@path id: int32): NoteLink | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/note-links/all") @get @behavior("listPage", "NoteLink") @capability("notes.read")
  op listNoteLinks(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): NoteLinkPage | Invalid | Unauthorized | Forbidden;
  @route("/api/note-links") @get @behavior("queryPage", "NoteLink") @queryOrder("id", "asc") @capability("notes.read")
  op linksOf(
    @query @queryFilter("source", "eq") note?: int32,
    @query @queryFilter("kind", "in") kind?: LinkKind[],
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): NoteLinkPage | Invalid | Unauthorized | Forbidden;
  @route("/api/note-links/{id}") @delete @behavior("delete", "NoteLink") @capability("notes.write")
  op unlinkNotes(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Notebook") @capability("public")
  op health(): Health;
}
