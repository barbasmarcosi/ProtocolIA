import "@protocolia/domain";
using ProtocolIA.Domain;
// Review draft, NOT a ProtocolIA application contract. See ../README.md.
// Authority: NC State CSC217 Lab 11, Invalid Course/Student/Faculty Records.
namespace PackSchedulerDraft;

@minLength(4)
@maxLength(8)
@pattern("^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$")
scalar CourseName extends string;

@minLength(3)
@maxLength(3)
@pattern("^[0-9]{3}$")
scalar Section extends string;

@minValue(1)
@maxValue(5)
scalar CreditHours extends int32;

@minValue(10)
@maxValue(250)
scalar EnrollmentCapacity extends int32;

@minValue(3)
@maxValue(18)
scalar MaximumStudentCredits extends int32;

@minValue(1)
@maxValue(3)
scalar MaximumFacultyCourses extends int32;

// Logical pair only; this model does not enforce database uniqueness.
model CourseIdentity {
  name: CourseName;
  section: Section;
}

// Proposed wire representation: minutes since midnight, converted from source HHMM.
// Scheduled meetings only; arranged meetings and weekly conflicts are separate.
model MeetingTimeRange {
  @minValue(0) @maxValue(1439) startMinute: int32;
  @minValue(0) @maxValue(1439) @atLeastField("startMinute") endMinute: int32;
}
