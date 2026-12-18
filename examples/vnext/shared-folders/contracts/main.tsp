import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 second witness (an archive, a domain outside the known evaluation
// systems): access granted per record, inherited down a hierarchy, and
// reached through relations. Archivists keep folders and form circles. A
// folder may sit inside another folder; whoever holds a level on a folder
// holds at least that level on every folder below it. A folder's keeper
// shares it with an archivist or a whole circle; documents are filed in a
// folder by anyone who may write it and only their author changes them.
// Moving a folder needs write on the folder and on its new parent, and a
// folder can never end up inside itself or below its own descendants.
// A curator holds admin on every folder.
@service(#{ title: "Shared Folders" })
namespace SharedFolders {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum ArchivistRole { archivist: "archivist", curator: "curator" }
  @entity @account("email", "archivists.self,folders.read,folders.write,folders.curate", "Bearer", "generated")
  @accountRoles("role", "archivist", "archivist=archivists.self,folders.read,folders.write;curator=archivists.self,folders.read,folders.write,folders.curate", "curator")
  model Archivist {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: ArchivistRole;
  }
  model Enrolling { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Enrolled { enrolled: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: ArchivistRole; }
  @route("/api/archivists") @post @behavior("create", "Archivist") @capability("public")
  op enroll(@body input: Enrolling): { @statusCode _: 201; @body result: Enrolled; } | Invalid | Conflict;
  @route("/api/archivists/session") @post @behavior("login", "Archivist") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/archivists/me") @get @behavior("currentAccount", "Archivist") @capability("archivists.self")
  op me(): Me | Unauthorized;

  enum FolderLevel { read: "read", write: "write", admin: "admin" }
  enum CircleLevel { read: "read", admin: "admin" }

  @entity @accessVia("parent") @view("Carpetas")
  model Folder {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("folders.curate") @minLength(1) @maxLength(128) keeper: string;
    @reference("Folder", "cascade", "write") parent?: int32 | null;
    @minLength(1) @maxLength(80) title: string;
  }
  model FolderInput { parent?: int32 | null; @minLength(1) @maxLength(80) title: string; }
  model FolderChange { parent?: int32 | null; @minLength(1) @maxLength(80) title?: string; }
  model FolderPage { items: Folder[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/folders") @post @behavior("create", "Folder") @capability("folders.write")
  op createFolder(@body input: FolderInput): { @statusCode _: 201; @body folder: Folder; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/folders/{id}") @get @behavior("get", "Folder") @capability("folders.read")
  op getFolder(@path id: int32): Folder | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/folders") @get @behavior("listPage", "Folder") @capability("folders.read")
  op listFolders(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): FolderPage | Invalid | Unauthorized | Forbidden;
  @route("/api/folders/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Folder") @editFields("parent,title") @capability("folders.write")
  op changeFolder(@path id: int32, @body input: FolderChange): Folder | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/folders/{id}") @delete @behavior("delete", "Folder") @capability("folders.write")
  op removeFolder(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @view("Círculos")
  model Circle {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) founder: string;
    @minLength(1) @maxLength(80) name: string;
  }
  model CircleInput { @minLength(1) @maxLength(80) name: string; }
  model CirclePage { items: Circle[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/circles") @post @behavior("create", "Circle") @capability("folders.write")
  op formCircle(@body input: CircleInput): { @statusCode _: 201; @body circle: Circle; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/circles/{id}") @get @behavior("get", "Circle") @capability("folders.read")
  op getCircle(@path id: int32): Circle | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/circles") @get @behavior("listPage", "Circle") @capability("folders.read")
  op listCircles(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CirclePage | Invalid | Unauthorized | Forbidden;
  @route("/api/circles/{id}") @delete @behavior("delete", "Circle") @capability("folders.write")
  op dissolveCircle(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("circle", "archivist", "level") @uniqueTogether("circle,archivist")
  model CircleMember {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Circle", "cascade") circle: int32;
    @reference("Archivist", "cascade") @minLength(36) @maxLength(36) archivist: string;
    level: CircleLevel;
  }
  model CircleMemberInput { circle: int32; @minLength(36) @maxLength(36) archivist: string; level: CircleLevel; }
  model CircleMemberPage { items: CircleMember[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/circle-members") @post @behavior("create", "CircleMember") @capability("folders.write")
  op addCircleMember(@body input: CircleMemberInput): { @statusCode _: 201; @body member: CircleMember; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/circle-members/{id}") @get @behavior("get", "CircleMember") @capability("folders.read")
  op getCircleMember(@path id: int32): CircleMember | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/circle-members") @get @behavior("listPage", "CircleMember") @capability("folders.read")
  op listCircleMembers(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CircleMemberPage | Invalid | Unauthorized | Forbidden;
  @route("/api/circle-members/{id}") @delete @behavior("delete", "CircleMember") @capability("folders.write")
  op removeCircleMember(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("folder", "archivist", "level") @uniqueTogether("folder,archivist")
  model FolderShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Folder", "cascade") folder: int32;
    @reference("Archivist", "cascade") @minLength(36) @maxLength(36) archivist: string;
    level: FolderLevel;
  }
  model FolderShareInput { folder: int32; @minLength(36) @maxLength(36) archivist: string; level: FolderLevel; }
  model ShareChange { level: FolderLevel; }
  model FolderSharePage { items: FolderShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/folder-shares") @post @behavior("create", "FolderShare") @capability("folders.write")
  op shareFolder(@body input: FolderShareInput): { @statusCode _: 201; @body share: FolderShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/folder-shares/{id}") @get @behavior("get", "FolderShare") @capability("folders.read")
  op getFolderShare(@path id: int32): FolderShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/folder-shares") @get @behavior("listPage", "FolderShare") @capability("folders.read")
  op listFolderShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): FolderSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/folder-shares/{id}") @put @behavior("patchFields", "FolderShare") @editFields("level") @capability("folders.write")
  op changeFolderShare(@path id: int32, @body input: ShareChange): FolderShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/folder-shares/{id}") @delete @behavior("delete", "FolderShare") @capability("folders.write")
  op revokeFolderShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("folder", "circle", "level") @uniqueTogether("folder,circle")
  model FolderCircleShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Folder", "cascade") folder: int32;
    @reference("Circle", "cascade", "read") circle: int32;
    level: FolderLevel;
  }
  model FolderCircleShareInput { folder: int32; circle: int32; level: FolderLevel; }
  model FolderCircleSharePage { items: FolderCircleShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/folder-circle-shares") @post @behavior("create", "FolderCircleShare") @capability("folders.write")
  op shareFolderWithCircle(@body input: FolderCircleShareInput): { @statusCode _: 201; @body share: FolderCircleShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/folder-circle-shares/{id}") @get @behavior("get", "FolderCircleShare") @capability("folders.read")
  op getFolderCircleShare(@path id: int32): FolderCircleShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/folder-circle-shares") @get @behavior("listPage", "FolderCircleShare") @capability("folders.read")
  op listFolderCircleShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): FolderCircleSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/folder-circle-shares/{id}") @delete @behavior("delete", "FolderCircleShare") @capability("folders.write")
  op revokeFolderCircleShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessVia("folder") @view("Documentos")
  model Document {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) author: string;
    @reference("Folder", "cascade", "write") folder: int32;
    @minLength(1) @maxLength(120) title: string;
  }
  model DocumentInput { folder: int32; @minLength(1) @maxLength(120) title: string; }
  model DocumentChange { @minLength(1) @maxLength(120) title: string; }
  model DocumentPage { items: Document[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/documents") @post @behavior("create", "Document") @capability("folders.write")
  op fileDocument(@body input: DocumentInput): { @statusCode _: 201; @body document: Document; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/documents/{id}") @get @behavior("get", "Document") @capability("folders.read")
  op getDocument(@path id: int32): Document | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/documents") @get @behavior("listPage", "Document") @capability("folders.read")
  op listDocuments(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): DocumentPage | Invalid | Unauthorized | Forbidden;
  @route("/api/documents/{id}") @put @behavior("patchFields", "Document") @editFields("title") @capability("folders.write")
  op retitleDocument(@path id: int32, @body input: DocumentChange): Document | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/documents/{id}") @delete @behavior("delete", "Document") @capability("folders.write")
  op removeDocument(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Folder") @capability("public")
  op health(): Health;
}
