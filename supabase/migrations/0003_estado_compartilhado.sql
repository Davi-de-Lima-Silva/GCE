create table public.gce_estado (
 empresa_id uuid primary key references public.empresas(id),
 revisao bigint not null default 0,
 dados jsonb not null default '{}'::jsonb,
 constraint formato check (jsonb_typeof(dados)='object' and not dados ?| array['users','companies','memberships','recoveries','attempts','support','grants'])
);
alter table public.gce_estado enable row level security;
revoke all on public.gce_estado from anon, authenticated, public;
grant select,update(dados,revisao) on public.gce_estado to authenticated;
insert into public.gce_estado(empresa_id) select id from public.empresas;
create policy administradores on public.gce_estado for all to authenticated using (
 exists(select 1 from public.membros m where m.empresa_id=gce_estado.empresa_id and m.usuario_id=(select auth.uid()) and m.ativo and m.papel='administrador')
);
create function public.gce_validar_revisao() returns trigger language plpgsql set search_path='' as $$
begin
 if new.revisao <> old.revisao + 1 then raise exception 'Revisao invalida'; end if;
 return new;
end $$;
revoke execute on function public.gce_validar_revisao() from public,anon,authenticated;
create trigger verificar_revisao before update on public.gce_estado for each row execute function public.gce_validar_revisao();