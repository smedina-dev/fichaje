  alter table public.emisiones_punto
    drop constraint if exists emisiones_punto_created_by_fkey;

  alter table public.emisiones_punto
    add constraint emisiones_punto_created_by_fkey
    foreign key (created_by) references public.profiles(id);
