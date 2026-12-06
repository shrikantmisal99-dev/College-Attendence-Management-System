# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants

1. **Identity & RBAC Integrity**:
   - Users creating their own `/users/{userId}` document must have `request.auth.uid == userId`, `request.auth.token.email_verified == true`, and `role == 'student'` unless created by an authenticated Admin (`isAdmin()`).
   - No user may self-elevate their `role` to `'admin'` or `'faculty'` on `/users/{userId}`, nor write to `/admins/{adminId}` unless already an Admin (`isAdmin()`).
   - Bootstrapped administrator (`shrikant.misal.ce@ghristu.edu.in`) is only recognized when `request.auth.token.email_verified == true`.

2. **PII Isolation**:
   - `/users/{userId}` contains `email` and `mobile` and is readable ONLY by the document owner (`request.auth.uid == userId`) or `isAdmin()`.
   - `/students/{studentId}` and `/faculty/{facultyId}` contain `email` and `mobile` and are readable ONLY by `isAdmin()`, `isFaculty()`, or the matched owner (`resource.data.userId == request.auth.uid`).
   - `/events/{eventId}` stores zero PII (`coordinatorName` and `coordinatorDepartment` only) and zero plaintext `attendanceCode` (only a 64-char SHA-256 `attendanceCodeHash`).

3. **Secret Isolation (`/eventCodes/{eventId}`)**:
   - Plaintext `attendanceCode` values live strictly in `/eventCodes/{eventId}`, readable and writable ONLY by `isAdmin()` or `isFaculty()`. Students cannot read `/eventCodes/{eventId}`.

4. **Registration & Anti-Duplication**:
   - `/registrations/{registrationId}` requires deterministic ID `{eventId}_{studentUid}` on student self-registration, guaranteeing one registration per student per event.
   - Referenced `/events/{eventId}` must exist via `exists()`, and `event.status` must not be `'cancelled'` or `'completed'`.
   - When a student creates or cancels a registration, `events/{eventId}.registeredCount` may only change by `+1` or `-1`.

5. **Attendance Authorization & Anti-Tampering**:
   - Students can ONLY mark their own attendance (`attendanceId == eventId + '_' + request.auth.uid`, `studentUid == request.auth.uid`, `markedBy == request.auth.uid`, `status == 'present'`, `method in ['qr', 'code']`) when they hold an active registration (`status == 'registered'`) at `/registrations/{eventId}_{request.auth.uid}`.
   - Students cannot update or delete attendance records after submission.
   - Manual attendance (`method == 'manual'`) and attendance updates are strictly restricted to `isAdmin()` or `isFaculty()`.

6. **Temporal & Schema Integrity**:
   - Every write enforces `isValid[Entity](incoming())`, strict `keys().hasAll(...)` / `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` bounds, regex ID validation (`isValidId`), and `request.time` server timestamps for `createdAt`, `updatedAt`, `registeredAt`, and `markedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Role Self-Elevation on Signup**: Student writes `/users/stu1` with `{ uid: "stu1", role: "admin", ... }` -> **REJECTED** (`PERMISSION_DENIED`).
2. **Role Escalation on Update**: Student updates `/users/stu1` with `{ role: "faculty" }` -> **REJECTED** (`PERMISSION_DENIED`).
3. **Unverified Admin Email Spoof**: User with `email: "shrikant.misal.ce@ghristu.edu.in"` and `email_verified: false` reads `/users` or writes `/events` -> **REJECTED** (`PERMISSION_DENIED`).
4. **Shadow / Ghost Field Injection**: Admin creates `/events/evt1` with valid fields plus extra `ghostAdminOverride: true` -> **REJECTED** (`PERMISSION_DENIED`).
5. **PII Scraping on Users**: Student attempts `list` or `get` on `/users/otherUid` -> **REJECTED** (`PERMISSION_DENIED`).
6. **Student Scraping Attendance Codes**: Student attempts `get` or `list` on `/eventCodes/evt1` -> **REJECTED** (`PERMISSION_DENIED`).
7. **Unregistered Student Attendance Forgery**: Student who is NOT registered for `evt1` attempts `create` on `/attendance/evt1_stu1` -> **REJECTED** (`PERMISSION_DENIED`).
8. **Student Manual Attendance Spoofing**: Student attempts `create` on `/attendance/evt1_stu1` with `method: "manual"` or `studentUid: "otherStu"` -> **REJECTED** (`PERMISSION_DENIED`).
9. **Student Attendance Tampering**: Student attempts `update` or `delete` on `/attendance/evt1_stu1` -> **REJECTED** (`PERMISSION_DENIED`).
10. **Non-Deterministic Registration Bypass**: Student attempts `create` on `/registrations/randomId123` to register twice for `evt1` -> **REJECTED** (`PERMISSION_DENIED`).
11. **Client Timestamp Forgery**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` (`request.time`) -> **REJECTED** (`PERMISSION_DENIED`).
12. **Resource Poisoning via Oversized ID / String**: Attacker submits `/events/aaaa...200chars` or 10KB `venue` string -> **REJECTED** (`PERMISSION_DENIED`).
