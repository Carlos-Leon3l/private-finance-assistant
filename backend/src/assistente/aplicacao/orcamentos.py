"""Casos de uso de metas mensais por categoria (RF-04): finos sobre `RepositorioOrcamentos`.

Erros vem das portas: `OrcamentoInvalido` (422), `NaoEncontrado` (404).
"""

from assistente.dominio.orcamento import LIMITE_MAXIMO_CENTAVOS, Orcamento
from assistente.portas.repositorio import OrcamentoInvalido, UnidadeDeTrabalho

__all__ = ["definir_orcamento", "listar_orcamentos", "remover_orcamento"]


def listar_orcamentos(repo: UnidadeDeTrabalho) -> list[Orcamento]:
    return repo.orcamentos.listar()


def definir_orcamento(
    repo: UnidadeDeTrabalho, categoria_id: int, limite_centavos: int
) -> Orcamento:
    if (
        isinstance(limite_centavos, bool)
        or not isinstance(limite_centavos, int)
        or not 0 < limite_centavos <= LIMITE_MAXIMO_CENTAVOS
    ):
        raise OrcamentoInvalido("limite deve ser um inteiro positivo em centavos")
    return repo.orcamentos.definir(categoria_id, limite_centavos)


def remover_orcamento(repo: UnidadeDeTrabalho, categoria_id: int) -> None:
    repo.orcamentos.remover(categoria_id)
