"""Portas de mercado (RF-02, RF-03): fontes externas e repositorio de mercado.

Fontes (`FonteIndicadores`, `FonteCotacoes`, `FonteNoticias`) so recebem codigos de
series, tickers e URLs de feeds: nunca dados do usuario (RNF-01). Falhas viram
`ErroFonte` com um CODIGO sanitizado (`[a-z0-9_:]`, ate 40 caracteres), nunca a
mensagem da excecao original.

Erros do repositorio herdam de `assistente.portas.repositorio` e mapeiam para HTTP
como os demais (`NaoEncontrado` -> 404, `Conflito` -> 409, `Invalido` -> 422).
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal, Protocol

from assistente.dominio.mercado import (
    LIMITE_ATIVOS,
    OrigemBriefing,
    Ponto,
    SituacaoAtivo,
    TipoAtivo,
)
from assistente.portas.fila import sanitizar_codigo_erro
from assistente.portas.repositorio import Conflito, Invalido

__all__ = [
    "AtivoAcompanhado",
    "AtivoDuplicado",
    "AtivoNaoEncontradoNaFonte",
    "Briefing",
    "Coleta",
    "ErroFonte",
    "FonteCotacoes",
    "FonteDuplicada",
    "FonteIndicadores",
    "FonteNoticia",
    "FonteNoticias",
    "IntervaloCotacoes",
    "LimiteAtivos",
    "MercadoInvalido",
    "NovaNoticia",
    "Noticia",
    "RepositorioMercado",
]

IntervaloCotacoes = Literal["5y", "1mo"]


# --------------------------------------------------------------------------- erros


class ErroFonte(Exception):
    """Falha de uma fonte externa. `codigo` e sanitizado e e a unica mensagem."""

    def __init__(self, codigo: str) -> None:
        self.codigo = sanitizar_codigo_erro(codigo)
        super().__init__(self.codigo)


class AtivoNaoEncontradoNaFonte(ErroFonte):
    """Ticker inexistente na fonte: o ativo vai a `nao_encontrado` (sem nova tentativa)."""

    def __init__(self) -> None:
        super().__init__("nao_encontrado")


class AtivoDuplicado(Conflito):
    """Ja existe ativo acompanhado com esse ticker."""


class FonteDuplicada(Conflito):
    """Ja existe fonte de noticias com essa URL."""


class LimiteAtivos(Invalido):
    def __init__(self) -> None:
        super().__init__(f"limite de {LIMITE_ATIVOS} ativos acompanhados")


class MercadoInvalido(Invalido):
    """Ticker, nome, URL ou valor invalido. A mensagem nunca ecoa o valor recebido."""


# ------------------------------------------------------------------------ registros


@dataclass(frozen=True, slots=True)
class AtivoAcompanhado:
    id: int
    codigo: str
    nome: str
    tipo: TipoAtivo
    ordem: int
    ativo: bool
    situacao: SituacaoAtivo


@dataclass(frozen=True, slots=True)
class FonteNoticia:
    id: int
    nome: str
    url: str
    ativa: bool


@dataclass(frozen=True, slots=True)
class NovaNoticia:
    """Item lido de um feed: so titulo, link e data (sem HTML). Sem data -> `coletada_em`."""

    titulo: str
    link: str
    publicada_em: datetime | None


@dataclass(frozen=True, slots=True)
class Noticia:
    id: int
    fonte_id: int
    fonte_nome: str
    titulo: str
    link: str
    publicada_em: datetime
    coletada_em: datetime


@dataclass(frozen=True, slots=True)
class Coleta:
    fonte: str
    ultima_tentativa_em: datetime
    ultimo_sucesso_em: datetime | None
    erro: str | None


@dataclass(frozen=True, slots=True)
class Briefing:
    id: int
    gerado_em: datetime
    origem: OrigemBriefing
    texto: str
    fatos: Mapping[str, object]


# -------------------------------------------------------------------------- fontes


class FonteIndicadores(Protocol):
    def buscar_indicador(self, sgs: int, ultimas: int) -> list[Ponto]:
        """Ultimas `ultimas` observacoes da serie SGS (taxa_e4). Falha -> `ErroFonte`."""
        ...


class FonteCotacoes(Protocol):
    def buscar_cotacoes(self, ticker: str, intervalo: IntervaloCotacoes) -> list[Ponto]:
        """Fechamentos diarios (valor_e4; `None` = lacuna). Ticker inexistente ->
        `AtivoNaoEncontradoNaFonte`; outra falha -> `ErroFonte`."""
        ...


class FonteNoticias(Protocol):
    def buscar_noticias(self, url: str) -> list[NovaNoticia]:
        """Itens de um feed RSS 2.0/Atom (https). Falha -> `ErroFonte`."""
        ...


# --------------------------------------------------------------------- repositorio


class RepositorioMercado(Protocol):
    # Ativos acompanhados (ticker validado por `validar_ticker`; no maximo 30).
    def listar_ativos(self, somente_ativos: bool = False) -> list[AtivoAcompanhado]: ...

    def obter_ativo(self, ativo_id: int) -> AtivoAcompanhado:
        """Inexistente -> `NaoEncontrado`."""
        ...

    def adicionar_ativo(self, codigo: str, nome: str, tipo: TipoAtivo) -> AtivoAcompanhado:
        """Ticker invalido -> `MercadoInvalido`; repetido -> `AtivoDuplicado`;
        ja ha 30 -> `LimiteAtivos`. Entra no fim da ordem."""
        ...

    def atualizar_ativo(
        self,
        ativo_id: int,
        *,
        codigo: str | None = None,
        nome: str | None = None,
        tipo: TipoAtivo | None = None,
        ordem: int | None = None,
        ativo: bool | None = None,
    ) -> AtivoAcompanhado:
        """Qualquer edicao devolve a situacao a `ok` (nova tentativa na proxima coleta)."""
        ...

    def remover_ativo(self, ativo_id: int) -> None: ...

    def marcar_situacao_ativo(self, codigo: str, situacao: SituacaoAtivo) -> None: ...

    # Fontes de noticias (so `https`; a validacao de rede e do adaptador).
    def listar_fontes(self, somente_ativas: bool = False) -> list[FonteNoticia]: ...

    def obter_fonte(self, fonte_id: int) -> FonteNoticia: ...

    def adicionar_fonte(self, nome: str, url: str) -> FonteNoticia:
        """URL nao `https` -> `MercadoInvalido`; repetida -> `FonteDuplicada`."""
        ...

    def atualizar_fonte(
        self,
        fonte_id: int,
        *,
        nome: str | None = None,
        url: str | None = None,
        ativa: bool | None = None,
    ) -> FonteNoticia: ...

    def remover_fonte(self, fonte_id: int) -> None:
        """Remove a fonte e as noticias dela."""
        ...

    # Cotacoes e indicadores (`serie` = `bcb:432`, `yahoo:^BVSP`, ...).
    def gravar_cotacoes(self, serie: str, pontos: Sequence[Ponto]) -> int:
        """Upsert idempotente por (serie, data); lacunas ignoradas. Devolve os gravados."""
        ...

    def serie(self, serie: str, desde: date | None = None, ate: date | None = None) -> list[Ponto]:
        """Pontos em ordem de data, de `desde` ate `ate` (ambos inclusive; `None` = aberto)."""
        ...

    def ultima_data(self, serie: str) -> date | None: ...

    # Noticias.
    def gravar_noticias(self, fonte_id: int, noticias: Sequence[NovaNoticia]) -> int:
        """Insere as novas; repetidas por (fonte, link normalizado) e links invalidos
        sao ignorados. Devolve as inseridas."""
        ...

    def listar_noticias(self, limite: int = 20) -> list[Noticia]:
        """Mais recentes primeiro; o mesmo link normalizado em dois feeds aparece uma vez."""
        ...

    # Coletas (uma linha por fonte: `bcb:432`, `yahoo:^BVSP`, `rss:3`, ...).
    def registrar_coleta(self, fonte: str, codigo_erro: str | None = None) -> None:
        """Sem `codigo_erro` = sucesso. O codigo e sanitizado antes de gravar."""
        ...

    def listar_coletas(self) -> list[Coleta]: ...

    def ultimo_sucesso(self) -> datetime | None:
        """Instante do sucesso mais recente de qualquer fonte (`ultima_coleta`)."""
        ...

    # Briefings.
    def salvar_briefing(
        self, origem: OrigemBriefing, texto: str, fatos: Mapping[str, object]
    ) -> Briefing: ...

    def ultimo_briefing(self) -> Briefing | None: ...

    # Retencao (ao fim de cada coleta).
    def aplicar_retencao(self) -> tuple[int, int]:
        """Apaga noticias com mais de 30 dias e cotacoes com mais de 5 anos.
        Devolve (noticias, cotacoes) apagadas."""
        ...
