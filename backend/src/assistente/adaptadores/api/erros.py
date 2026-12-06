"""Erros HTTP no formato RFC 7807 (`application/problem+json`) - RF-09, RNF-01.

Regras de privacidade:
- erros de dominio usam so a mensagem da propria excecao (que, por contrato das portas,
  nunca carrega descricao, valor nem numero de conta);
- erros de validacao trazem apenas `loc` + `type` de cada item: nunca o `input` nem a
  `msg` do Pydantic (que pode repetir trechos do valor enviado);
- excecoes inesperadas viram 500 com texto generico (sem o texto da excecao).
"""

from collections.abc import Mapping
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from assistente.adaptadores.leitores import PerfilInvalido
from assistente.aplicacao.acesso import (
    CodigoInvalido,
    CredenciaisInvalidas,
    ErroAcesso,
    JaConfigurado,
    NaoAutenticado,
    SenhaAtualIncorreta,
    SessaoExpirada,
)
from assistente.aplicacao.importar_extrato import ImportacaoInvalida
from assistente.dominio.acesso import ErroValidacaoAcesso
from assistente.portas.leitor_extrato import (
    ErroLeituraExtrato,
    ExtratoInvalido,
    FormatoNaoSuportado,
)
from assistente.portas.repositorio import (
    CategoriaEmUso,
    CategoriaProtegida,
    Conflito,
    ErroRepositorio,
    Invalido,
    NaoEncontrado,
)

__all__ = [
    "MEDIA_TYPE_PROBLEMA",
    "ErroApi",
    "ItemValidacao",
    "Problema",
    "registrar_tratadores",
    "resposta_problema",
]

MEDIA_TYPE_PROBLEMA = "application/problem+json"
_PREFIXO_TIPO = "urn:assistente:problema:"

_TITULOS = {
    400: "Requisicao invalida",
    401: "Nao autenticado",
    403: "Proibido",
    404: "Nao encontrado",
    405: "Metodo nao permitido",
    409: "Conflito",
    413: "Arquivo grande demais",
    415: "Tipo de arquivo nao suportado",
    422: "Entrada invalida",
    429: "Muitas tentativas",
    500: "Erro interno",
}


class ItemValidacao(BaseModel):
    loc: list[str | int]
    type: str


class Problema(BaseModel):
    """Corpo de erro RFC 7807 (campos extras opcionais conforme o problema)."""

    type: str
    title: str
    status: int
    detail: str
    erros: list[ItemValidacao] | None = None
    linha: int | None = None
    coluna: str | None = None
    motivo: str | None = None
    em_uso: int | None = None


class ErroApi(Exception):
    """Erro HTTP da propria camada de API (ex.: 413, 415), com detalhe fixo e seguro."""

    def __init__(
        self,
        status: int,
        codigo: str,
        detail: str,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(codigo)
        self.status = status
        self.codigo = codigo
        self.detail = detail
        self.headers = dict(headers or {})


def resposta_problema(
    status: int,
    codigo: str,
    detail: str,
    extras: Mapping[str, Any] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    corpo: dict[str, Any] = {
        "type": f"{_PREFIXO_TIPO}{codigo}",
        "title": _TITULOS.get(status, "Erro"),
        "status": status,
        "detail": detail,
    }
    if extras:
        corpo.update({k: v for k, v in extras.items() if v is not None})
    return JSONResponse(
        corpo, status_code=status, media_type=MEDIA_TYPE_PROBLEMA, headers=dict(headers or {})
    )


def _validacao(_: Request, erro: Exception) -> JSONResponse:
    assert isinstance(erro, RequestValidationError)
    itens = []
    for e in erro.errors():
        loc = [p if isinstance(p, int) else str(p) for p in e.get("loc", ())]
        itens.append({"loc": loc, "type": str(e.get("type", "invalido"))})
    return resposta_problema(
        422, "validacao", "a requisicao tem campos invalidos", {"erros": itens}
    )


def _http(_: Request, erro: Exception) -> JSONResponse:
    assert isinstance(erro, StarletteHTTPException)
    status = erro.status_code
    codigo = {404: "rota_inexistente", 405: "metodo_nao_permitido"}.get(status, "http")
    # O detalhe padrao do Starlette ("Not Found", ...) nao contem dados da requisicao,
    # mas usamos um texto fixo por status para nao depender disso.
    return resposta_problema(status, codigo, _TITULOS.get(status, "erro http").lower())


def _api(_: Request, erro: Exception) -> JSONResponse:
    assert isinstance(erro, ErroApi)
    return resposta_problema(erro.status, erro.codigo, erro.detail, headers=erro.headers)


# Status e texto fixo de cada falha de acesso (a mensagem da excecao nunca e usada).
_ACESSO: dict[type[ErroAcesso], tuple[int, str]] = {
    NaoAutenticado: (401, "sessao ausente ou invalida"),
    SessaoExpirada: (401, "sessao expirada; entre de novo"),
    CredenciaisInvalidas: (401, "Usuário ou senha incorretos."),
    JaConfigurado: (409, "a instalacao ja foi configurada"),
    SenhaAtualIncorreta: (400, "a senha atual nao confere"),
    CodigoInvalido: (400, "codigo invalido ou expirado"),
}


def _acesso(_: Request, erro: Exception) -> JSONResponse:
    assert isinstance(erro, ErroAcesso)
    status, detalhe = _ACESSO.get(type(erro), (400, "falha de acesso"))
    return resposta_problema(status, erro.codigo, detalhe)


def _validacao_acesso(_: Request, erro: Exception) -> JSONResponse:
    # So o codigo fixo (ex.: `senha_curta`): nunca o valor recebido.
    assert isinstance(erro, ErroValidacaoAcesso)
    if erro.codigo == "codigo_invalido":
        return resposta_problema(400, erro.codigo, "codigo invalido ou expirado")
    return resposta_problema(422, erro.codigo, "entrada de acesso invalida")


def _extrato(_: Request, erro: Exception) -> JSONResponse:
    if isinstance(erro, ExtratoInvalido):
        return resposta_problema(
            422,
            "extrato_invalido",
            "extrato invalido",
            {"motivo": erro.motivo, "linha": erro.linha, "coluna": erro.coluna},
        )
    if isinstance(erro, FormatoNaoSuportado):
        return resposta_problema(
            422, "formato_nao_suportado", "formato ainda nao suportado", {"motivo": erro.motivo}
        )
    return resposta_problema(422, "extrato_invalido", "extrato invalido")


def _importacao(_: Request, erro: Exception) -> JSONResponse:
    return resposta_problema(422, "importacao_invalida", str(erro), {"motivo": str(erro)})


def _perfil(_: Request, erro: Exception) -> JSONResponse:
    return resposta_problema(422, "perfil_invalido", str(erro))


def _repositorio(_: Request, erro: Exception) -> JSONResponse:
    if isinstance(erro, NaoEncontrado):
        return resposta_problema(404, "nao_encontrado", str(erro))
    if isinstance(erro, CategoriaEmUso):
        return resposta_problema(409, "categoria_em_uso", str(erro), {"em_uso": erro.em_uso})
    if isinstance(erro, Conflito):
        return resposta_problema(409, _codigo_classe(erro), str(erro))
    if isinstance(erro, CategoriaProtegida):
        return resposta_problema(422, "categoria_protegida", str(erro))
    if isinstance(erro, Invalido):
        return resposta_problema(422, _codigo_classe(erro), str(erro))
    return resposta_problema(500, "erro_interno", "erro interno")


def _codigo_classe(erro: Exception) -> str:
    nome = type(erro).__name__
    return "".join(f"_{c.lower()}" if c.isupper() else c for c in nome).lstrip("_")


def registrar_tratadores(app: FastAPI) -> None:
    """Registra os tratadores. A ordem de especificidade e resolvida pelo Starlette (MRO)."""
    app.add_exception_handler(RequestValidationError, _validacao)
    app.add_exception_handler(StarletteHTTPException, _http)
    app.add_exception_handler(ErroApi, _api)
    app.add_exception_handler(ErroAcesso, _acesso)
    app.add_exception_handler(ErroValidacaoAcesso, _validacao_acesso)
    # ImportacaoInvalida herda de Invalido (repositorio) e de ValueError: tratador proprio.
    app.add_exception_handler(ImportacaoInvalida, _importacao)
    app.add_exception_handler(ErroLeituraExtrato, _extrato)
    app.add_exception_handler(PerfilInvalido, _perfil)
    app.add_exception_handler(ErroRepositorio, _repositorio)
