"""`/mercado`, `/noticias` e `/briefing` (Fase 2, RF-05; Fase 3a, RF-11).

Listas (RF-11): a lista da casa e as fontes de noticias sao lidas por todos e escritas so
pelo admin (403 `so_admin`); a lista pessoal so e vista e editada pelo dono (o repositorio
tem o escopo do usuario da sessao: id de ativo pessoal de outro usuario da 404).

Leituras vem do SQLite (coletado pelo worker): a tela abre na hora e funciona offline.
`POST /mercado/atualizar` so enfileira a coleta (idempotente: com outra pendente ou em
andamento, devolve a mesma tarefa). Valores sempre inteiros (`valor_e4`/`taxa_e4`).
"""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import StringConstraints

from assistente.adaptadores.api.dtos import (
    AtivoDto,
    AtualizarAtivoEntrada,
    AtualizarFonteEntrada,
    BriefingDto,
    FonteNoticiaDto,
    MercadoDto,
    NoticiaDto,
    NovaFonteEntrada,
    NovoAtivoEntrada,
    SerieMercadoDto,
    TarefaEnfileiradaDto,
)
from assistente.adaptadores.api.erros import ErroApi, Problema
from assistente.adaptadores.api.rotas import (
    EXIGE_SESSAO,
    PREFIXO,
    AdminDep,
    RepoDep,
    UsuarioAtualDep,
)
from assistente.aplicacao.acesso import UsuarioAtual
from assistente.aplicacao.mercado import (
    LimiteCodigos,
    Periodo,
    consultar_mercado,
    consultar_serie,
    hoje_brasilia,
)
from assistente.dominio.mercado import LIMITE_ATIVOS, TickerInvalido
from assistente.portas.fila import TIPO_COLETAR_MERCADO
from assistente.portas.mercado import (
    LIMITE_CODIGOS_COLETA,
    LIMITE_PESSOAL,
    LIMITE_VISIVEIS,
    EscopoAtivo,
)
from assistente.portas.repositorio import UnidadeDeTrabalho

__all__ = ["obter_hoje", "router"]

router = APIRouter(prefix=PREFIXO, dependencies=EXIGE_SESSAO)

LIMITE_NOTICIAS = 100
TAMANHO_MAXIMO_TICKER = 15
_P = {"model": Problema}


def obter_hoje() -> date:
    """Data de hoje em Brasilia (UTC-03:00). Dependencia para os testes fixarem o relogio."""
    return hoje_brasilia()


HojeDep = Annotated[date, Depends(obter_hoje)]


def _exigir_admin_na_casa(usuario: UsuarioAtual, escopo: EscopoAtivo) -> None:
    if escopo is EscopoAtivo.CASA and not usuario.admin:
        raise ErroApi(403, "so_admin", "so o admin pode alterar a lista da casa")


def _ativo_editavel(repo: UnidadeDeTrabalho, usuario: UsuarioAtual, ativo_id: int) -> None:
    """404 se o ativo nao existe ou e pessoal de outro usuario; 403 se e da casa e quem
    pede nao e admin."""
    _exigir_admin_na_casa(usuario, repo.mercado.obter_ativo(ativo_id).escopo)


# ------------------------------------------------------------------- consultas


@router.get(
    "/mercado",
    response_model=MercadoDto,
    tags=["mercado"],
    summary="Indicadores do BCB, ativos da casa e da lista pessoal (variacoes) e a ultima coleta",
)
def mercado(repo: RepoDep, hoje: HojeDep) -> MercadoDto:
    return MercadoDto.de(consultar_mercado(repo.mercado, hoje))


@router.get(
    "/mercado/serie",
    response_model=SerieMercadoDto,
    tags=["mercado"],
    responses={422: _P},
    summary="Series em base 100 no periodo, com o CDI acumulado como referencia",
)
def serie(
    repo: RepoDep,
    hoje: HojeDep,
    codigos: Annotated[
        list[Annotated[str, StringConstraints(max_length=TAMANHO_MAXIMO_TICKER)]] | None,
        Query(
            max_length=LIMITE_VISIVEIS,
            description="tickers (repetir o parametro); sem nenhum: os ativos da casa e os"
            " da lista pessoal",
        ),
    ] = None,
    periodo: Periodo = "1a",
) -> SerieMercadoDto:
    try:
        resultado = consultar_serie(repo.mercado, codigos, periodo, hoje)
    except (TickerInvalido, LimiteCodigos):
        raise ErroApi(422, "codigos_invalidos", "codigos de ativos invalidos") from None
    return SerieMercadoDto.de(resultado)


@router.get(
    "/noticias",
    response_model=list[NoticiaDto],
    tags=["noticias"],
    responses={422: _P},
    summary="Manchetes mais recentes (sem duplicatas entre feeds)",
)
def noticias(
    repo: RepoDep, limite: Annotated[int, Query(ge=1, le=LIMITE_NOTICIAS)] = 20
) -> list[NoticiaDto]:
    return [NoticiaDto.de(n) for n in repo.mercado.listar_noticias(limite)]


@router.get(
    "/briefing",
    response_model=BriefingDto,
    tags=["mercado"],
    responses={404: _P},
    summary="Ultimo resumo do dia (404 se ainda nao houver)",
)
def briefing(repo: RepoDep) -> BriefingDto:
    ultimo = repo.mercado.ultimo_briefing()
    if ultimo is None:
        raise ErroApi(404, "briefing_inexistente", "ainda nao ha resumo do dia")
    return BriefingDto.de(ultimo)


@router.post(
    "/mercado/atualizar",
    status_code=202,
    response_model=TarefaEnfileiradaDto,
    tags=["mercado"],
    summary="Enfileira a coleta de mercado no worker (idempotente)",
)
def atualizar(repo: RepoDep) -> TarefaEnfileiradaDto:
    return TarefaEnfileiradaDto(tarefa_id=repo.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO))


# ---------------------------------------------------------------------- ativos


@router.get(
    "/mercado/ativos",
    response_model=list[AtivoDto],
    tags=["mercado"],
    summary="Lista da casa e depois a lista pessoal (inclusive os desligados), cada uma na"
    " sua ordem",
)
def listar_ativos(repo: RepoDep) -> list[AtivoDto]:
    return [AtivoDto.de(a) for a in repo.mercado.listar_ativos_do_usuario()]


@router.post(
    "/mercado/ativos",
    status_code=201,
    response_model=AtivoDto,
    tags=["mercado"],
    responses={403: _P, 409: _P, 422: _P},
    summary=(
        f"Acompanha um ticker na lista pessoal (no maximo {LIMITE_PESSOAL}) ou na da casa"
        f" (so admin, no maximo {LIMITE_ATIVOS}); ate {LIMITE_CODIGOS_COLETA} codigos"
        " distintos coletados"
    ),
)
def criar_ativo(entrada: NovoAtivoEntrada, repo: RepoDep, usuario: UsuarioAtualDep) -> AtivoDto:
    _exigir_admin_na_casa(usuario, entrada.escopo)
    return AtivoDto.de(
        repo.mercado.adicionar_ativo(entrada.codigo, entrada.nome, entrada.tipo, entrada.escopo)
    )


@router.patch(
    "/mercado/ativos/{ativo_id}",
    response_model=AtivoDto,
    tags=["mercado"],
    responses={403: _P, 404: _P, 409: _P, 422: _P},
    summary="Edita ticker, nome, tipo, ordem ou se esta ligado (volta a situacao a ok)",
)
def atualizar_ativo(
    ativo_id: int, entrada: AtualizarAtivoEntrada, repo: RepoDep, usuario: UsuarioAtualDep
) -> AtivoDto:
    _ativo_editavel(repo, usuario, ativo_id)
    return AtivoDto.de(
        repo.mercado.atualizar_ativo(
            ativo_id,
            codigo=entrada.codigo,
            nome=entrada.nome,
            tipo=entrada.tipo,
            ordem=entrada.ordem,
            ativo=entrada.ativo,
        )
    )


@router.delete(
    "/mercado/ativos/{ativo_id}",
    status_code=204,
    response_class=Response,
    tags=["mercado"],
    responses={403: _P, 404: _P},
    summary="Deixa de acompanhar o ativo",
)
def remover_ativo(ativo_id: int, repo: RepoDep, usuario: UsuarioAtualDep) -> Response:
    _ativo_editavel(repo, usuario, ativo_id)
    repo.mercado.remover_ativo(ativo_id)
    return Response(status_code=204)


# ---------------------------------------------------------------------- fontes


@router.get(
    "/noticias/fontes",
    response_model=list[FonteNoticiaDto],
    tags=["noticias"],
    summary="Fontes de noticias (feeds RSS/Atom)",
)
def listar_fontes(repo: RepoDep) -> list[FonteNoticiaDto]:
    return [FonteNoticiaDto.de(f) for f in repo.mercado.listar_fontes()]


@router.post(
    "/noticias/fontes",
    status_code=201,
    response_model=FonteNoticiaDto,
    tags=["noticias"],
    responses={403: _P, 409: _P, 422: _P},
    summary="Cadastra um feed (so https; so admin)",
)
def criar_fonte(entrada: NovaFonteEntrada, repo: RepoDep, _admin: AdminDep) -> FonteNoticiaDto:
    return FonteNoticiaDto.de(repo.mercado.adicionar_fonte(entrada.nome, entrada.url))


@router.patch(
    "/noticias/fontes/{fonte_id}",
    response_model=FonteNoticiaDto,
    tags=["noticias"],
    responses={403: _P, 404: _P, 409: _P, 422: _P},
    summary="Edita nome, URL ou se a fonte esta ativa (so admin)",
)
def atualizar_fonte(
    fonte_id: int, entrada: AtualizarFonteEntrada, repo: RepoDep, _admin: AdminDep
) -> FonteNoticiaDto:
    return FonteNoticiaDto.de(
        repo.mercado.atualizar_fonte(
            fonte_id, nome=entrada.nome, url=entrada.url, ativa=entrada.ativa
        )
    )


@router.delete(
    "/noticias/fontes/{fonte_id}",
    status_code=204,
    response_class=Response,
    tags=["noticias"],
    responses={403: _P, 404: _P},
    summary="Remove a fonte e as manchetes dela (so admin)",
)
def remover_fonte(fonte_id: int, repo: RepoDep, _admin: AdminDep) -> Response:
    repo.mercado.remover_fonte(fonte_id)
    return Response(status_code=204)
