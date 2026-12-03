import "@typespec/http";
import "./domain-draft.tsp";
using TypeSpec.Http;
using PackSchedulerDraft;

// Transport proposal only. This is not an executable ProtocolIA contract.
// No capability grants, authentication provider, SQL or domain decorators.
@service(#{title: "PackScheduler enrollment — REVIEW ONLY"})
namespace PackSchedulerReview;

enum MembershipState { enrolled, waitlisted }

model Membership {
  course: CourseIdentity;
  state: MembershipState;
}

@error model InvalidInput {
  @statusCode status: 400;
  code: "invalid_input";
  message: string;
}
@error model Unauthenticated {
  @statusCode status: 401;
  code: "unauthenticated";
  message: string;
}
@error model Forbidden {
  @statusCode status: 403;
  code: "forbidden";
  message: string;
}
@error model Missing {
  @statusCode status: 404;
  code: "not_found";
  message: string;
}
@error model EnrollmentConflict {
  @statusCode status: 409;
  code: "duplicate_course" | "schedule_conflict" | "capacity_exhausted" | "credits_exceeded";
  message: string;
}

@doc("UC14 transport proposal. Actor comes from the authenticated session; no student identity is supplied by the caller. Admission must commit atomically. Both admitted and waiting entries reserve credits and schedule time (owner-approved adaptation).")
@route("/api/me/enrollments") @post
op enroll(@body course: CourseIdentity): {
  @statusCode status: 201;
  @body membership: Membership;
} | InvalidInput | Unauthenticated | Forbidden | Missing | EnrollmentConflict;

@doc("UC15 transport proposal. Withdraw only the authenticated actor. The response does not disclose the promoted student's identity. FIFO promotion preserves the credits and schedule time reserved on entry. Waiting-entry removal still needs a precise transition contract.")
@route("/api/me/enrollments/{name}/{section}") @delete
op withdraw(@path name: CourseName, @path section: Section): {
  @statusCode status: 204;
} | InvalidInput | Unauthenticated | Forbidden | Missing;
