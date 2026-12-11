-- Perfis "cadastro" (secretária: só procedimentos e insumos) e "gestor" (gestor da clínica: vê tudo, edita o cadastro).
alter table public.membros drop constraint if exists membros_papel_check;
alter table public.membros add constraint membros_papel_check check (papel in ('editor', 'leitura', 'cliente', 'cadastro', 'gestor'));

-- Documentos que o cadastro lê (o necessário para montar procedimentos e fichas técnicas) e que cadastro e gestor gravam.
create or replace function public.pode_ler_doc(c uuid, p text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.e_admin_tbw() or coalesce(
    case public.papel_na_clinica(c)
      when 'cadastro' then p in ('base/procedimentos', 'base/insumos', 'config/geral', 'estrutura/config')
      else public.papel_na_clinica(c) is not null
    end, false);
$$;

create or replace function public.pode_editar_doc(c uuid, p text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.pode_editar(c)
    or (coalesce(public.papel_na_clinica(c) in ('cadastro', 'gestor'), false) and p in ('base/procedimentos', 'base/insumos'));
$$;

revoke execute on function public.pode_ler_doc(uuid, text) from public, anon;
revoke execute on function public.pode_editar_doc(uuid, text) from public, anon;
grant execute on function public.pode_ler_doc(uuid, text) to authenticated;
grant execute on function public.pode_editar_doc(uuid, text) to authenticated;

drop policy if exists documentos_ler on public.documentos;
create policy documentos_ler on public.documentos for select to authenticated using (public.pode_ler_doc(clinica_id, path));
drop policy if exists documentos_alterar on public.documentos;
create policy documentos_alterar on public.documentos for update to authenticated using (public.pode_editar_doc(clinica_id, path)) with check (public.pode_editar_doc(clinica_id, path));
drop policy if exists documentos_inserir on public.documentos;
create policy documentos_inserir on public.documentos for insert to authenticated with check (public.pode_editar_doc(clinica_id, path));
-- exclusão continua só para edição (equipe) e administradores: documentos_excluir usa pode_editar(clinica_id)
