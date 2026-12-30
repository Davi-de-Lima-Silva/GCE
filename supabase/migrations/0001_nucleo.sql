-- Etapa 1: empresas, vínculos, catálogo, estoque e venda atômica. NÃO EXECUTADO ainda.
create table empresas (id uuid primary key default gen_random_uuid(), nome text not null);
create table membros (empresa_id uuid not null references empresas, usuario_id uuid not null references auth.users,
  papel text not null check (papel in ('administrador','funcionario')), ativo boolean not null default true,
  primary key (empresa_id, usuario_id));
create table produtos (id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas,
  nome text not null, ativo boolean not null default true, unique (empresa_id, id));
create table variantes (id uuid primary key default gen_random_uuid(), empresa_id uuid not null, produto_id uuid not null,
  codigo text not null, atributos jsonb not null default '{}', minimo int check (minimo >= 0),
  fisico int not null default 0 check (fisico >= 0), reservado int not null default 0 check (reservado >= 0 and reservado <= fisico),
  unique (empresa_id, id), foreign key (empresa_id, produto_id) references produtos (empresa_id, id));
create unique index variantes_codigo on variantes (empresa_id, lower(trim(codigo)));
create table vendas (id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas,
  chave uuid not null, pedido jsonb not null, total_centavos bigint not null check (total_centavos >= 0),
  pagamento text not null check (pagamento in ('pendente','concluido')),
  forma text check (forma in ('pix','credito','debito','dinheiro')),
  autor uuid not null, criado_em timestamptz not null default now(), unique (empresa_id, chave));
create table movimentos (id bigint generated always as identity primary key, empresa_id uuid not null, variante_id uuid not null,
  tipo text not null, diferenca int not null, anterior int not null, posterior int not null, venda_id uuid references vendas,
  autor uuid not null, criado_em timestamptz not null default now(),
  foreign key (empresa_id, variante_id) references variantes (empresa_id, id));
create index movimentos_data on movimentos (empresa_id, criado_em);

create function eh_membro(e uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from membros where empresa_id = e and usuario_id = auth.uid() and ativo) $$;

-- leitura só da própria empresa; sem política de escrita, o navegador não altera nada direto
alter table empresas enable row level security;
alter table membros enable row level security;
alter table produtos enable row level security;
alter table variantes enable row level security;
alter table vendas enable row level security;
alter table movimentos enable row level security;
create policy ler on empresas for select using (eh_membro(id));
create policy ler on membros for select using (eh_membro(empresa_id));
create policy ler on produtos for select using (eh_membro(empresa_id));
create policy ler on variantes for select using (eh_membro(empresa_id));
create policy ler on vendas for select using (eh_membro(empresa_id));
create policy ler on movimentos for select using (eh_membro(empresa_id));

-- itens: [{"variante":"uuid","quantidade":2}]
create function registrar_venda(p_empresa uuid, p_chave uuid, p_itens jsonb, p_total bigint, p_pagamento text, p_forma text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_pedido jsonb := jsonb_build_array(p_itens, p_total, p_pagamento, p_forma); v_antigo vendas; r record; s variantes;
begin
  if not coalesce(eh_membro(p_empresa), false) then raise exception 'Sem permissão'; end if;
  -- serializa reenvios da mesma operação
  perform pg_advisory_xact_lock(hashtextextended(p_empresa::text || p_chave::text, 0));
  select * into v_antigo from vendas where empresa_id = p_empresa and chave = p_chave;
  if found then
    if v_antigo.pedido <> v_pedido then raise exception 'Chave já usada com outro conteúdo'; end if;
    return v_antigo.id;
  end if;
  if coalesce(jsonb_array_length(p_itens), 0) = 0 then raise exception 'Venda sem itens'; end if;
  insert into vendas (empresa_id, chave, pedido, total_centavos, pagamento, forma, autor)
    values (p_empresa, p_chave, v_pedido, p_total, p_pagamento, p_forma, auth.uid()) returning id into v_id;
  for r in select (i->>'variante')::uuid as variante, sum((i->>'quantidade')::int)::int as qtd, bool_and(coalesce((i->>'quantidade')::int > 0, false)) as ok
           from jsonb_array_elements(p_itens) i group by 1 order by 1 loop
    if not r.ok then raise exception 'Quantidade inválida'; end if;
    select v.* into s from variantes v join produtos p on p.id = v.produto_id and p.ativo
      where v.id = r.variante and v.empresa_id = p_empresa for update of v;
    if not found then raise exception 'Variação indisponível'; end if;
    if s.fisico - s.reservado < r.qtd then raise exception 'Estoque insuficiente em %', s.codigo; end if;
    update variantes set fisico = fisico - r.qtd where id = s.id;
    insert into movimentos (empresa_id, variante_id, tipo, diferenca, anterior, posterior, venda_id, autor)
      values (p_empresa, s.id, 'venda', -r.qtd, s.fisico, s.fisico - r.qtd, v_id, auth.uid());
  end loop;
  return v_id;
end $$;
revoke execute on function registrar_venda from public, anon;
grant execute on function registrar_venda to authenticated;
