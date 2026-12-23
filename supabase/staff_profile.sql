-- Remove staff profile fields no longer stored in staff_users.
ALTER TABLE public.staff_users
  DROP COLUMN IF EXISTS department,
  DROP COLUMN IF EXISTS position;
