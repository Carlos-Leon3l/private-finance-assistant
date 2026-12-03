"""Caso de uso: correcao manual de categoria que vira regra (RF-06)."""

from dataclasses import dataclass

from assistente.aplicacao.escolha_regra import escolher_regra, ordenar_regras
from assistente.dominio.normalizacao import derivar_padrao_regra
from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.repositorio import (
    CategoriaInvalida,
    NaoEncontrado,
    TransacaoRegistro,
    UnidadeDeTrabalho,
)

__all__ = ["MOTIVO_GENERICA", "ResultadoCorrecao", "corrigir_categoria"]

MOTIVO_GENERICA = "generica"


@dataclass(frozen=True, slots=True)
class ResultadoCorrecao:
    transacao: TransacaoRegistro
    regra_criada: bool
    motivo: str | None
    reaplicadas: int
    regra: Regra | None = None


def corrigir_categoria(
    repo: UnidadeDeTrabalho, transacao_id: int, categoria_id: int, criar_regra: bool = True
) -> ResultadoCorrecao:
    """Grava `origem=usuario` com qualquer categoria ATIVA (mesmo de tipo diferente do sinal).

    Com `criar_regra`, deriva o padrao da descricao; padrao generico demais ->
    `regra_criada=False, motivo="generica"`. A regra guarda o sinal da transacao e e
    reaplicada so a transacoes do mesmo sinal cuja origem nao e `usuario`;
    `reaplicadas` conta as que mudaram de fato.
    """
    with repo.transacao():
        transacao = repo.transacoes.obter(transacao_id)
        if transacao is None:
            raise NaoEncontrado("transacao inexistente")
        categoria = repo.categorias.obter(categoria_id)
        if categoria is None:
            raise NaoEncontrado("categoria inexistente")
        if not categoria.ativa:
            raise CategoriaInvalida("categoria inativa")

        repo.transacoes.atualizar_categoria(
            transacao_id, categoria_id, Origem.USUARIO, Estado.CLASSIFICADA
        )

        regra: Regra | None = None
        motivo: str | None = None
        reaplicadas = 0
        if criar_regra:
            padrao = derivar_padrao_regra(transacao.descricao)
            if padrao is None:
                motivo = MOTIVO_GENERICA
            else:
                regra = repo.regras.criar_ou_atualizar(padrao, transacao.sinal, categoria_id)
                reaplicadas = _reaplicar(repo, regra)

        repo.fila.limpar_falhas_resolvidas()
        atualizada = repo.transacoes.obter(transacao_id)
        if atualizada is None:  # defesa: removida no meio da operacao
            raise NaoEncontrado("transacao inexistente")
    return ResultadoCorrecao(
        transacao=atualizada,
        regra_criada=regra is not None,
        motivo=motivo,
        reaplicadas=reaplicadas,
        regra=regra,
    )


def _reaplicar(repo: UnidadeDeTrabalho, regra: Regra) -> int:
    """Aplica `regra` onde ela e a VENCEDORA (mesma escolha da importacao, RF-05.1):
    uma regra de padrao mais longo que ja casa com a descricao continua valendo.
    Transacoes ja na mesma categoria (qualquer origem) sao puladas e nao contam."""
    regras = ordenar_regras(
        r for r in repo.regras.listar(apenas_ativas=True) if r.sinal is regra.sinal
    )
    candidatas = repo.transacoes.por_ids(repo.transacoes.ids_para_regra(regra.padrao, regra.sinal))
    alteradas = 0
    for t in candidatas:
        if t.categoria_id == regra.categoria_id:
            continue
        vencedora = escolher_regra(regras, t.descricao_regra, t.sinal)
        if vencedora is None or vencedora.id != regra.id:
            continue
        if repo.transacoes.atualizar_categoria_se_nao_usuario(
            t.id, regra.categoria_id, Origem.REGRA, Estado.CLASSIFICADA
        ):
            alteradas += 1
    return alteradas
