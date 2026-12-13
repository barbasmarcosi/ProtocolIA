import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S23b contrast domain: a playlist may repeat a track. Synthetic.
@service(#{title:"S23b playlist view"})
namespace ViewPlaylist {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity model Playlist { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; }
 model PlaylistInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; }
 model PlaylistPage {items:Playlist[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/playlists") @post @behavior("create","Playlist") @capability("playlists.write")
 op createPlaylist(@body input:PlaylistInput):{@statusCode _:201;@body result:Playlist;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/playlists/{code}") @get @behavior("get","Playlist") @capability("playlists.read")
 op getPlaylist(@path code:string):Playlist|Missing|Unauthorized|Forbidden;
 @route("/api/playlists") @get @behavior("listPage","Playlist") @capability("playlists.read")
 op listPlaylist(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PlaylistPage|Invalid|Unauthorized|Forbidden;

 @entity model Track { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @minValue(1) @maxValue(3600) seconds:int32; }
 model TrackInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @minValue(1) @maxValue(3600) seconds:int32; }
 model TrackPage {items:Track[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/tracks") @post @behavior("create","Track") @capability("tracks.write")
 op createTrack(@body input:TrackInput):{@statusCode _:201;@body result:Track;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/tracks/{code}") @get @behavior("get","Track") @capability("tracks.read")
 op getTrack(@path code:string):Track|Missing|Unauthorized|Forbidden;
 @route("/api/tracks") @get @behavior("listPage","Track") @capability("tracks.read")
 op listTrack(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TrackPage|Invalid|Unauthorized|Forbidden;

 @entity model Entry { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Playlist","restrict") @minLength(1) @maxLength(30) playlistCode:string; @reference("Track","restrict") @minLength(1) @maxLength(30) trackCode:string; @minValue(1) @maxValue(100000) position:int32; }
 model EntryInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) playlistCode:string; @minLength(1) @maxLength(30) trackCode:string; @minValue(1) @maxValue(100000) position:int32; }
 model EntryPage {items:Entry[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/entries") @post @behavior("create","Entry") @capability("entries.write")
 op createEntry(@body input:EntryInput):{@statusCode _:201;@body result:Entry;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/entries/{code}") @get @behavior("get","Entry") @capability("entries.read")
 op getEntry(@path code:string):Entry|Missing|Unauthorized|Forbidden;
 @route("/api/entries") @get @behavior("listPage","Entry") @capability("entries.read")
 op listEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EntryPage|Invalid|Unauthorized|Forbidden;

 @entity model Note { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Playlist","restrict") @minLength(1) @maxLength(30) playlistCode:string; @minLength(1) @maxLength(200) body:string; @minValue(1) @maxValue(100000) posted:int32; @minLength(1) @maxLength(40) mood?:string; }
 model NoteInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) playlistCode:string; @minLength(1) @maxLength(200) body:string; @minValue(1) @maxValue(100000) posted:int32; @minLength(1) @maxLength(40) mood?:string; }
 model NotePage {items:Note[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/notes") @post @behavior("create","Note") @capability("notes.write")
 op createNote(@body input:NoteInput):{@statusCode _:201;@body result:Note;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/notes/{code}") @get @behavior("get","Note") @capability("notes.read")
 op getNote(@path code:string):Note|Missing|Unauthorized|Forbidden;
 @route("/api/notes") @get @behavior("listPage","Note") @capability("notes.read")
 op listNote(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):NotePage|Invalid|Unauthorized|Forbidden;

 model EntryItem { position:int32; trackCode:string; title:string; seconds:int32; }
 model NoteItem { body:string; mood:string|null; }
 model PlaylistViewBody { code:string; title:string; entries:EntryItem[]; notes:NoteItem[]; entryCount:int32; distinctTracks:int32; uniqueSeconds:int32; }
 model PlaylistView { playlist:PlaylistViewBody; }
 // Repeated tracks appear in every entry, but uniqueSeconds counts each track once.
 @route("/api/playlists/{code}/view") @get @behavior("view","Playlist") @readResponse("playlist","code,title")
 @readCollection("entries","Entry","playlistCode","position,trackCode,trackCode.title,trackCode.seconds","position","asc","all")
 @readCollection("notes","Note","playlistCode","body,mood","posted","desc","all")
 @readAggregate("entryCount","count","Entry","playlistCode")
 @readAggregate("distinctTracks","countDistinct","Entry","playlistCode","trackCode")
 @readAggregate("uniqueSeconds","sumDistinct","Entry","playlistCode","trackCode.seconds")
 @capability("playlists.read")
 op playlistView(@path code:string):PlaylistView|Missing|Invalid|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","Playlist") @capability("public") op health():Health;
}
