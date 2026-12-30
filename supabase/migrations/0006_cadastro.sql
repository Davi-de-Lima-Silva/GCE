-- Regras adicionais sem modificar os registros antigos.
create function gce_priv.documento(s text) returns boolean language plpgsql immutable set search_path='' as $$
declare i int; j int; soma int; peso int; n int:=length(s);
begin
 if s is null or s !~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$' or s=repeat(left(s,1),n) then return false; end if;
 for i in n-2..n-1 loop
 soma:=0;
 for j in 1..i loop
 peso:=case when n=11 then i+2-j else 2+mod(i-j,8) end;
 soma:=soma+(ascii(substr(s,j,1))-48)*peso;
 end loop;
 if substr(s,i+1,1)::int<>(case when mod(soma,11)<2 then 0 else 11-mod(soma,11) end) then return false; end if;
 end loop;
 return true;
end $$;
create function gce_priv.validar_cadastro() returns trigger language plpgsql security definer set search_path='' as $$
declare x jsonb; items jsonb:=coalesce(new.dados->'customers','[]');
begin
 if jsonb_typeof(items)<>'array' then raise exception 'Clientes inválidos'; end if;
 for x in select value from jsonb_array_elements(items) loop
 if x->>'companyId' is distinct from new.empresa_id::text or coalesce(trim(x->>'id'),'')='' or coalesce(trim(x->>'name'),'')='' or (coalesce(x->>'doc','')<>'' and not gce_priv.documento(x->>'doc')) then raise exception 'Cliente inválido'; end if;
 end loop;
 if exists(select from jsonb_array_elements(items) t group by t->>'id' having count(*)>1) or exists(select from jsonb_array_elements(items) t where t->>'doc'<>'' group by t->>'doc' having count(*)>1) then raise exception 'Cliente repetido'; end if;
 for x in select value from jsonb_array_elements(coalesce(new.dados->'sales','[]')||coalesce(new.dados->'orders','[]')||coalesce(new.dados->'products','[]')||coalesce(new.dados->'variants','[]')||coalesce(new.dados->'balances','[]')) loop
 if x->>'companyId' is distinct from new.empresa_id::text then raise exception 'Empresa divergente'; end if;
 if x->>'customerId' is not null and not exists(select from jsonb_array_elements(items) t where t->>'id'=x->>'customerId') then raise exception 'Vínculo inválido'; end if;
 if x ? 'physical' and ((x->>'physical')::int < (x->>'reserved')::int or (x->>'reserved')::int<0) then raise exception 'Saldo inválido'; end if;
 end loop;
 return new;
end $$;
create trigger gce_cadastro before update on public.gce_estado for each row execute function gce_priv.validar_cadastro();
create table public.gce_fiscal(
 empresa_id uuid primary key references public.empresas,
 versao int not null default 1,
 cadastro jsonb not null check(jsonb_typeof(cadastro)='object'),
 cnpj text generated always as (nullif(cadastro->>'cnpj','')) stored unique,
 check(cnpj is null or (length(cnpj)=14 and gce_priv.documento(cnpj))),
 check(coalesce(cadastro->>'cep','') ~ '^([0-9]{8})?$' and coalesce(cadastro->>'ibge','') ~ '^([0-9]{7})?$')
);
alter table public.gce_fiscal enable row level security;
revoke all on public.gce_fiscal from public,anon,authenticated;
grant select on public.gce_fiscal to authenticated;
create policy fiscais_leitura on public.gce_fiscal for select to authenticated using(public.gce_admin(empresa_id));
create function public.salvar_emitente(empresa uuid,esperada int,campos jsonb) returns int language plpgsql security definer set search_path='' as $$
declare v int;
begin
 if not public.gce_admin(empresa) then raise exception 'Acesso restrito'; end if;
 if exists(select from jsonb_each(campos) where key not in ('legal','cnpj','ie','im','cnae','secondary','nature','regime','opened','cep','uf','city','ibge','district','street','number','extra','email','phone','responsible','operation','series') or jsonb_typeof(value)<>'string' or length(value::text)>402) then raise exception 'Campo não permitido'; end if;
 if esperada=0 then insert into public.gce_fiscal(empresa_id,cadastro) values(empresa,campos) returning versao into v;
 else update public.gce_fiscal set versao=versao+1,cadastro=campos where empresa_id=empresa and versao=esperada returning versao into v;
 end if;
 if v is null then raise exception 'Cadastro alterado. Recarregue antes de salvar.'; end if;
 return v;
end $$;
revoke all on function public.salvar_emitente(uuid,int,jsonb) from public,anon;
grant execute on function public.salvar_emitente(uuid,int,jsonb) to authenticated;
