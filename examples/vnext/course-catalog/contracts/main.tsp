import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// GEN-4 witness (a domain outside the known evaluation systems): relational
// reads and addresses declared on the path. A lesson is created, read,
// edited, published and removed under its course (/courses/{course}/lessons/
// {lessonId}); the course comes from the path, never from the body, and a
// lesson of another course answers 404. Lessons are listed under a course,
// and under a course named by another unique field (its slug) with a state
// filter. Students are listed under a course through the enrollment link, and
// courses are searched by an enrolled student's e-mail (a link filter on the
// query) next to a text filter. Every scoped read needs the read grant of the
// parent (and of the link and its target); totals count only the scoped rows.
@service(#{ title: "Course Catalog" })
namespace CourseCatalog {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  @entity
  @view("Cursos")
  model Course {
    @publicIdentity @unique @minLength(1) @maxLength(20) @pattern("^[A-Z0-9-]+$") code: string;
    @unique @minLength(1) @maxLength(40) @pattern("^[a-z0-9-]+$") slug: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model CourseInput {
    @minLength(1) @maxLength(20) @pattern("^[A-Z0-9-]+$") code: string;
    @minLength(1) @maxLength(40) @pattern("^[a-z0-9-]+$") slug: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model CoursePage { items: Course[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }

  @route("/api/courses") @post @behavior("create", "Course") @capability("courses.write")
  op createCourse(@body input: CourseInput): { @statusCode _: 201; @body course: Course; } | Invalid | Conflict | Forbidden;
  @route("/api/courses/{code}") @get @behavior("get", "Course") @capability("courses.read")
  op getCourse(@path code: string): Course | Missing | Forbidden;
  @route("/api/courses") @get @behavior("listPage", "Course") @capability("courses.read")
  op listCourses(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CoursePage | Invalid | Forbidden;
  @route("/api/course-search") @get @behavior("queryPage", "Course") @queryOrder("code", "asc") @capability("courses.read")
  op searchCourses(
    @query @linkFilter("Enrollment", "course", "student", "email") studentEmail?: string,
    @query @queryFilter("title", "contains") title?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): CoursePage | Invalid | Forbidden;

  @entity
  @view("Lecciones")
  model Lesson {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Course", "restrict") @minLength(1) @maxLength(20) course: string;
    @minLength(1) @maxLength(80) title: string;
    @minValue(1) @maxValue(100) position: int32;
    @initial("draft") @minLength(1) @maxLength(20) state: string;
  }
  model LessonInput {
    @minLength(1) @maxLength(80) title: string;
    @minValue(1) @maxValue(100) position: int32;
  }
  model LessonTitle { @minLength(1) @maxLength(80) title: string; }
  model LessonPage { items: Lesson[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }

  @route("/api/courses/{course}/lessons") @post @behavior("create", "Lesson") @capability("lessons.write")
  op addLesson(@path @parentPath("course") course: string, @body input: LessonInput): { @statusCode _: 201; @body lesson: Lesson; } | Invalid | Missing | Forbidden;
  @route("/api/courses/{course}/lessons/{lessonId}") @get @behavior("get", "Lesson") @capability("lessons.read")
  op getLesson(@path @parentPath("course") course: string, @path lessonId: int32): Lesson | Missing | Invalid | Forbidden;
  @route("/api/lessons") @get @behavior("listPage", "Lesson") @capability("lessons.read")
  op listLessons(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): LessonPage | Invalid | Forbidden;
  @route("/api/lesson-search") @get @behavior("queryPage", "Lesson") @queryOrder("position", "asc") @capability("lessons.read")
  op searchLessons(
    @query @queryFilter("course", "eq") course?: string,
    @query @queryFilter("title", "contains") title?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): LessonPage | Invalid | Forbidden;
  @route("/api/courses/{course}/lessons") @get @behavior("queryPage", "Lesson") @queryOrder("position", "asc") @capability("lessons.read")
  op courseLessons(
    @path @parentPath("course") course: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): LessonPage | Invalid | Missing | Forbidden;
  @route("/api/catalog/{slug}/lessons") @get @behavior("queryPage", "Lesson") @queryOrder("position", "desc") @capability("lessons.read")
  op catalogLessons(
    @path @parentPath("course", "slug") slug: string,
    @query @queryFilter("state", "eq") state?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): LessonPage | Invalid | Missing | Forbidden;
  @route("/api/courses/{course}/lessons/{lessonId}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Lesson", "title", "title") @capability("lessons.write")
  op retitleLesson(@path @parentPath("course") course: string, @path lessonId: int32, @body input: LessonTitle): Lesson | Missing | Invalid | Forbidden;
  @route("/api/courses/{course}/lessons/{lessonId}/publish") @post @behavior("transition", "Lesson", "state") @transition("draft", "published") @capability("lessons.write")
  op publishLesson(@path @parentPath("course") course: string, @path lessonId: int32): Lesson | Missing | Conflict | Invalid | Forbidden;
  @route("/api/courses/{course}/lessons/{lessonId}") @delete @behavior("delete", "Lesson") @capability("lessons.write")
  op removeLesson(@path @parentPath("course") course: string, @path lessonId: int32): { @statusCode _: 204; } | Missing | Invalid | Forbidden;

  @entity
  @view("Estudiantes")
  model Student {
    @publicIdentity @unique @minLength(1) @maxLength(20) @pattern("^[a-z0-9_]+$") handle: string;
    @unique @minLength(3) @maxLength(80) email: string;
  }
  model StudentPage { items: Student[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/students") @post @behavior("create", "Student") @capability("students.write")
  op createStudent(@body input: Student): { @statusCode _: 201; @body student: Student; } | Invalid | Conflict | Forbidden;
  @route("/api/students/{handle}") @get @behavior("get", "Student") @capability("students.read")
  op getStudent(@path handle: string): Student | Missing | Forbidden;
  @route("/api/students") @get @behavior("listPage", "Student") @capability("students.read")
  op listStudents(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): StudentPage | Invalid | Forbidden;
  @route("/api/courses/{code}/students") @get @behavior("queryPage", "Student") @queryOrder("handle", "asc") @capability("students.read")
  op courseStudents(
    @path @linkFilter("Enrollment", "student", "course") code: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): StudentPage | Invalid | Missing | Forbidden;

  @entity
  @view("Inscripciones")
  model Enrollment {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Student", "restrict") @minLength(1) @maxLength(20) student: string;
    @reference("Course", "restrict") @minLength(1) @maxLength(20) course: string;
  }
  model EnrollmentInput {
    @minLength(1) @maxLength(20) student: string;
    @minLength(1) @maxLength(20) course: string;
  }
  model EnrollmentPage { items: Enrollment[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/enrollments") @post @behavior("create", "Enrollment") @capability("enrollments.write")
  op enroll(@body input: EnrollmentInput): { @statusCode _: 201; @body enrollment: Enrollment; } | Invalid | Conflict | Forbidden;
  @route("/api/enrollments/{id}") @get @behavior("get", "Enrollment") @capability("enrollments.read")
  op getEnrollment(@path id: int32): Enrollment | Missing | Invalid | Forbidden;
  @route("/api/enrollments") @get @behavior("listPage", "Enrollment") @capability("enrollments.read")
  op listEnrollments(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): EnrollmentPage | Invalid | Forbidden;
  @route("/api/enrollments/{id}") @delete @behavior("delete", "Enrollment") @capability("enrollments.write")
  op unenroll(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Forbidden;

  @route("/health") @get @behavior("health", "Course") @capability("public") op health(): Health;
}
