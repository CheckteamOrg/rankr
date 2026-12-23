/**
 * Temporary admin-only preview gate for Pick'ems.
 * While true:
 * - HeaderNav shows Pick'ems greyed out / disabled for non-admins.
 * - /pickems and /api/pickems/* are accessible only to Site Admins.
 * - /schedules hides Pick'ems split bars & Pick CTA from non-admins.
 * Flip to `false` when ready to launch Pick'ems publicly.
 */
export const PICKEMS_ADMIN_ONLY = true;
