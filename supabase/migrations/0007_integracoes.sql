-- Credencial exclusiva, provisionada fora do projeto. Nunca fornecer este papel ao navegador.
create role gce_fiscal_backend nologin noinherit nobypassrls;
grant usage on schema gce_priv,public to gce_fiscal_backend;
create function gce_priv.permitido(e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.membros where usuario_id=nullif(current_setting('gce.usuario',true),'')::uuid and empresa_id=e and ativo and papel='administrador') and e=nullif(current_setting('gce.empresa',true),'')::uuid
$$;
revoke all on function gce_priv.permitido(uuid) from public;
grant execute on function gce_priv.permitido(uuid) to gce_fiscal_backend;
grant select on public.gce_estado,public.gce_fiscal,public.empresas to gce_fiscal_backend;
create policy backend_estado on public.gce_estado for select to gce_fiscal_backend using(gce_priv.permitido(empresa_id));
create policy backend_perfil on public.gce_fiscal for select to gce_fiscal_backend using(gce_priv.permitido(empresa_id));
create policy backend_nome on public.empresas for select to gce_fiscal_backend using(gce_priv.permitido(id));
create table gce_priv.a1(empresa_id uuid primary key references public.empresas,cnpj text not null,vence timestamptz not null,impressao text not null,cofre text not null);
create table gce_priv.notas(
 empresa_id uuid references public.empresas not null, venda text not null, ref uuid default gen_random_uuid() primary key,
 ambiente text not null check(ambiente in ('homologacao','producao')), estado text not null default 'pendente' check(estado in ('pendente','autorizada','rejeitada','cancelada')),
 criado timestamptz not null default now(), requisicao text not null, resposta text, protocolo text,chave text,xml text,danfe text,
 unique(empresa_id,venda,ambiente), unique(empresa_id,ref));
create table gce_priv.eventos(empresa_id uuid not null references public.empresas, ref uuid, data timestamptz default now(), autor uuid not null,acao text not null,detalhes text, foreign key(empresa_id,ref) references gce_priv.notas(empresa_id,ref));
create index on gce_priv.eventos(empresa_id,ref,data);
create table gce_priv.importacoes(empresa_id uuid not null references public.empresas,loja text not null,pedido text not null,criado timestamptz default now(),situacao text not null default 'recebido',conteudo text not null,primary key(empresa_id,loja,pedido));
do $$ declare t text;
begin
 foreach t in array array['a1','notas','eventos','importacoes'] loop
 execute format('alter table gce_priv.%I enable row level security',t);
 execute format('revoke all on gce_priv.%I from public,anon,authenticated',t);
 execute format('grant select,insert on gce_priv.%I to gce_fiscal_backend',t);
 execute format('create policy por_empresa on gce_priv.%I to gce_fiscal_backend using(gce_priv.permitido(empresa_id)) with check(gce_priv.permitido(empresa_id))',t);
 end loop;
end $$;
grant update on gce_priv.a1,gce_priv.notas,gce_priv.importacoes to gce_fiscal_backend;

