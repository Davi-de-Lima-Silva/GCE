-- Exclusivamente administradores ativos das empresas vinculadas.
create index if not exists membros_por_usuario on public.membros(usuario_id,empresa_id) where ativo;
revoke execute on function public.gce_conta(text,text,uuid) from authenticated,anon,public;
create function public.gce_contexto(contexto uuid, acao text default 'ler', valor text default '', alvo uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); e uuid; adm boolean; mail text; v text:=btrim(valor); cod uuid; extra jsonb:='{}'; nomeperfil text;
begin
 select lower(email) into mail from auth.users where id=u and email_confirmed_at is not null and deleted_at is null;
 if mail is null then raise exception 'Confirme seu e-mail antes de continuar.'; end if;
 if acao<>'ler' then perform pg_advisory_xact_lock(hashtextextended(u::text,1)); end if;
 select empresa_id,papel='administrador' into e,adm from public.membros where usuario_id=u and ativo and (contexto is null or empresa_id=contexto) order by (papel='administrador') desc,empresa_id limit 1;
 if contexto is not null and e is null then raise exception 'Empresa não autorizada.'; end if;
 if contexto is null and acao not in ('ler','nome','criar','entrar') then raise exception 'Selecione uma empresa.'; end if;
 if acao='nome' then
  if length(v) not between 2 and 90 then raise exception 'Informe um nome de 2 a 90 caracteres.'; end if;
  insert into gce_priv.perfis values(u,v) on conflict(uid) do update set nome=excluded.nome;
 elsif acao in ('criar','entrar') then
  if exists(select from public.membros where usuario_id=u) and (acao='entrar' or not coalesce(adm,false)) then raise exception 'Esta conta já possui vínculo. Fale com o administrador.'; end if;
  if acao='criar' then
   if length(v) not between 2 and 90 then raise exception 'Informe o nome da empresa.'; end if;
   if exists(select from public.empresas f join public.membros m on m.empresa_id=f.id where m.usuario_id=u and lower(btrim(f.nome))=lower(v)) then raise exception 'Você já possui essa empresa.'; end if;
   insert into public.empresas(nome) values(v) returning id into e;
   insert into public.gce_estado(empresa_id) values(e);
   adm:=true;
  else
   delete from gce_priv.convites where codigo=alvo and email=mail and validade>now() returning empresa into e;
   if e is null then raise exception 'Convite vencido, cancelado ou destinado a outro e-mail.'; end if;
   adm:=false;
  end if;
  insert into public.membros(empresa_id,usuario_id,papel) values(e,u,case when adm then 'administrador' else 'funcionario' end);
 elsif acao<>'ler' then
  if not coalesce(adm,false) then raise exception 'Acesso restrito.'; end if;
  perform 1 from public.empresas where id=e for update;
  if not exists(select from public.membros where empresa_id=e and usuario_id=u and ativo and papel='administrador') then raise exception 'Acesso restrito.'; end if;
  if acao='empresa' then
   if length(v) not between 2 and 90 then raise exception 'Informe o nome da empresa.'; end if;
   update public.empresas set nome=v where id=e;
  elsif acao='convidar' then
   if v !~ '^[^ @]+@[^ @]+[.][^ @]+$' or length(v)>254 then raise exception 'Confira o e-mail.'; end if;
   if exists(select from public.membros m join auth.users a on m.usuario_id=a.id where m.empresa_id=e and lower(a.email)=lower(v)) then raise exception 'Essa pessoa já faz parte da equipe.'; end if;
   delete from gce_priv.convites where empresa=e and email=lower(v);
   insert into gce_priv.convites(empresa,email) values(e,lower(v)) returning codigo into cod;
   extra:=jsonb_build_object('codigo',cod);
  elsif acao='cancelar' then delete from gce_priv.convites where empresa=e and id=alvo;
  elsif acao='papel' and alvo<>u and v in ('administrador','funcionario') then
   update public.membros set papel=v where empresa_id=e and usuario_id=alvo and ativo;
   if not found then raise exception 'Pessoa não encontrada.'; end if;
  else raise exception 'Ação não permitida.'; end if;
 end if;
 select nome into nomeperfil from gce_priv.perfis where uid=u;
 return extra||jsonb_build_object('id',u,'nome',nomeperfil,'empresa',e,'titulo',(select nome from public.empresas where id=e),'admin',coalesce(adm,false),
 'equipe',coalesce((select jsonb_agg(jsonb_build_object('id',m.usuario_id,'nome',p.nome,'admin',m.papel='administrador','email',a.email) order by a.email) from public.membros m join auth.users a on a.id=m.usuario_id left join gce_priv.perfis p on p.uid=m.usuario_id where adm and m.empresa_id=e and m.ativo),'[]'),
 'convites',coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',email,'validade',validade)) from gce_priv.convites where adm and empresa=e and validade>now()),'[]'),
 'estoque',case when adm=false then (select jsonb_build_object('products',(select jsonb_agg(x-'fiscal') from jsonb_array_elements(dados->'products') x),'balances',dados->'balances','variants',(select jsonb_agg(x-'referenceCostCents') from jsonb_array_elements(dados->'variants') x)) from public.gce_estado where empresa_id=e) end);
end $$;
revoke all on function public.gce_contexto(uuid,text,text,uuid) from public,anon;
grant execute on function public.gce_contexto(uuid,text,text,uuid) to authenticated;

create function public.gce_central() returns table(id uuid,nome text) language sql stable security invoker set search_path='' as $$
 select e.id,e.nome from public.empresas e join public.membros m on m.empresa_id=e.id where m.usuario_id=auth.uid() and m.ativo and m.papel='administrador' order by e.nome
$$;
revoke all on function public.gce_central() from public,anon;
grant execute on function public.gce_central() to authenticated;

create or replace function public.gce_conta(acao text default 'ler', valor text default '', alvo uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare vinculos uuid[];
begin
 select array_agg(empresa_id) into vinculos from public.membros where usuario_id=auth.uid() and ativo;
 if cardinality(vinculos)>1 then raise exception 'Abra a versão com a Central de Empresas.'; end if;
 return public.gce_contexto(vinculos[1],acao,valor,alvo);
end $$;
grant execute on function public.gce_conta(text,text,uuid) to authenticated;
