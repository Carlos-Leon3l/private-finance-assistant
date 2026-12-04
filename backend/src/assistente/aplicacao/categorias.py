"""Casos de uso de categorias (RF-04): finos sobre `RepositorioCategorias`.

Erros de dominio vem das portas: `NomeDuplicado` (409), `CategoriaEmUso` (409),
`CategoriaProtegida` (422), `CategoriaInvalida` (422), `NaoEncontrado` (404).
"""

from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.portas.repositorio import CategoriaInvalida, NaoEncontrado, UnidadeDeTrabalho

__all__ = [
    "ativar_categoria",
    "criar_categoria",
    "desativar_categoria",
    "definir_investimento",
    "excluir_categoria",
    "listar_categorias",
    "obter_categoria",
    "renomear_categoria",
]


def _exigir(repo: UnidadeDeTrabalho, categoria_id: int) -> Categoria:
    categoria = repo.categorias.obter(categoria_id)
    if categoria is None:
        raise NaoEncontrado("categoria inexistente")
    return categoria


def listar_categorias(repo: UnidadeDeTrabalho, incluir_inativas: bool = False) -> list[Categoria]:
    return repo.categorias.listar(incluir_inativas=incluir_inativas)


def obter_categoria(repo: UnidadeDeTrabalho, categoria_id: int) -> Categoria:
    return _exigir(repo, categoria_id)


def criar_categoria(repo: UnidadeDeTrabalho, nome: str, tipo: TipoCategoria | str) -> Categoria:
    try:
        tipo_valido = TipoCategoria(tipo)
    except ValueError:
        raise CategoriaInvalida("tipo deve ser saida, entrada ou neutra") from None
    return repo.categorias.criar(nome, tipo_valido)


def renomear_categoria(repo: UnidadeDeTrabalho, categoria_id: int, nome: str) -> Categoria:
    _exigir(repo, categoria_id)
    return repo.categorias.renomear(categoria_id, nome)


def ativar_categoria(repo: UnidadeDeTrabalho, categoria_id: int) -> Categoria:
    _exigir(repo, categoria_id)
    return repo.categorias.ativar(categoria_id)


def desativar_categoria(repo: UnidadeDeTrabalho, categoria_id: int) -> Categoria:
    _exigir(repo, categoria_id)
    return repo.categorias.desativar(categoria_id)


def excluir_categoria(
    repo: UnidadeDeTrabalho, categoria_id: int, mover_para: int | None = None
) -> None:
    """Em uso sem `mover_para` -> `CategoriaEmUso` (com `em_uso`); protegida ->
    `CategoriaProtegida`. Com `mover_para`, transacoes e regras passam para o destino."""
    _exigir(repo, categoria_id)
    repo.categorias.excluir(categoria_id, mover_para=mover_para)


def definir_investimento(
    repo: UnidadeDeTrabalho, categoria_id: int, investimento: bool
) -> Categoria:
    _exigir(repo, categoria_id)
    return repo.categorias.definir_investimento(categoria_id, investimento)
