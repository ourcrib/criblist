// visibility.ts
// The one place the workspace's private-vs-family read predicate lives.
//
// Every read that returns projects, lists, tasks, custom fields, templates, or
// activity applies the same predicate:
//
//   (visibility = 'family' OR owner_user_id = ?)
//
// A row is visible when it is shared with the family or owned by the caller.
// The predicate is always parameterized — the `?` is bound to the authenticated
// JWT userId, never interpolated — and it is applied *both* to the row itself and
// to any parent container the row is nested under, so a container flipped
// `private` hides its nested lists, tasks, and subtasks at read time.
//
// This module exists so a change to the predicate lands everywhere at once, and
// so new routes do not re-derive (and accidentally weaken) it. AGENTS.md
// documents it as `visibilityClause(userId)`.

/**
 * The shared visibility predicate as a SQL fragment. The trailing `?` must be
 * bound to the authenticated userId.
 *
 * `userId` is accepted for the documented contract and for call-site clarity;
 * the fragment itself is identical for every caller, so the value is never
 * interpolated into SQL.
 */
export function visibilityClause(userId: string): string {
  void userId;
  return "(visibility = 'family' OR owner_user_id = ?)";
}
