-- Local database only: things the repo schema files assume but never create.
-- A copy of the online database replaces all of this.
alter table public.courses add column if not exists price_amount integer not null default 0;

create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

insert into storage.buckets (id, name, public)
select b.id, b.id, b.id not in ('assignment-files', 'assignment-submissions')
from unnest(array['app-releases', 'articles', 'assignment-files', 'assignment-submissions', 'avatars',
  'blog-images', 'book-covers', 'book-files', 'course-covers', 'events', 'lesson-files']) as b(id)
on conflict (id) do nothing;
