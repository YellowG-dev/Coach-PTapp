-- Step 10 · Phase 3 · fix: let the server functions read public.consents
--
-- WRITES (one grant). Run in the SQL Editor of the **PT app** project
-- (qpkdqyazdzhoohowkouy).
--
-- Why: wearable-connect v3 and wearable-sync v10 read `consents` with the
-- server key (role service_role). consents-schema.sql granted SELECT to
-- signed-in users only, and service_role does not get it automatically here,
-- so both functions fail with "permission denied for table consents".
-- Found 27 Dec 2026 when v10 was deployed and run live; v10 was rolled back.
-- The function tests use a fake database and cannot see table permissions.
--
-- Read-only: service_role still cannot insert, update or delete consent rows.
-- Dry run 27 Dec 2026 (rolled back): refused before the grant, reads 3 active
-- C2 rows after it, insert still refused, anon still has no access.

grant select on table public.consents to service_role;

-- Check afterwards (read-only), expected: true | false
--   select has_table_privilege('service_role', 'public.consents', 'select'),
--          has_table_privilege('service_role', 'public.consents', 'insert');
