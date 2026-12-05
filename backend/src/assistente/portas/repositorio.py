"""Portas de persistencia (repositorios + unidade de trabalho) usadas pela aplicacao.

Convencoes:
- dinheiro sempre em centavos `int` (nunca `float`);
- datas de transacao/saldo sao `datetime.date`; instantes sao `datetime` com fuso (UTC);
- as excecoes abaixo nunca carregam dados financeiros na mensagem (RNF-01) e mapeiam
  para HTTP: `NaoEncontrado` -> 404, `Conflito` -> 409, `Invalido` -> 422.
"""

import re
from collections.abc import Iterable, Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import TYPE_CHECKING, Literal, Protocol

from assistente.dominio.analise import DadosMes
from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.metricas import AgregadoMes
from assistente.dominio.orcamento import Orcamento
from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Estado, Origem, Sinal, Transacao
from assistente.portas.fila import Fila

if TYPE_CHECKING:  # evita ciclo: portas.mercado importa os erros daqui
    from assistente.portas.mercado import RepositorioMercado

__all__ = [
    "FORMATOS",
    "MAX_POR_PAGINA",
    "AgregadosDoMes",
    "ApelidoDuplicado",
    "CategoriaEmUso",
    "CategoriaInvalida",
    "CategoriaProtegida",
    "Conflito",
    "Conta",
    "ContadoresImportacao",
    "ErroRepositorio",
    "FiltroTransacoes",
    "Formato",
    "Importacao",
    "ImportacaoDuplicada",
    "Invalido",
    "NaoEncontrado",
    "NomeDuplicado",
    "NovaTransacao",
    "RegraDuplicada",
    "OrcamentoInvalido",
    "RepositorioCategorias",
    "RepositorioOrcamentos",
    "RepositorioContas",
    "RepositorioImportacoes",
    "RepositorioRegras",
    "RepositorioSaldos",
    "RepositorioTransacoes",
    "SaldoInformado",
    "TransacaoRegistro",
    "UnidadeDeTrabalho",
    "ViolacaoIntegridade",
]

Formato = Literal["ofx", "csv"]
FORMATOS: tuple[str, ...] = ("ofx", "csv")
MAX_POR_PAGINA = 200
_MES = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$", re.ASCII)


# --------------------------------------------------------------------------- erros


class ErroRepositorio(Exception):
    """Base dos erros de persistencia expostos a aplicacao."""


class NaoEncontrado(ErroRepositorio):
    """Registro inexistente (404)."""


class Conflito(ErroRepositorio):
    """Violacao de unicidade/estado (409)."""


class NomeDuplicado(Conflito):
    """Ja existe categoria com o mesmo nome (ignorando maiusculas e acentos)."""


class ApelidoDuplicado(Conflito):
    """O apelido ja pertence a outra conta."""


class RegraDuplicada(Conflito):
    """Ja existe regra com o mesmo (padrao, sinal)."""


class ImportacaoDuplicada(Conflito):
    """Ja existe importacao com o mesmo hash de arquivo."""


class CategoriaEmUso(Conflito):
    """Excluir categoria usada por transacoes exige `mover_para`."""

    def __init__(self, em_uso: int) -> None:
        super().__init__(f"categoria em uso por {em_uso} transacoes; informe mover_para")
        self.em_uso = em_uso


class Invalido(ErroRepositorio):
    """Operacao semanticamente invalida (422)."""


class CategoriaProtegida(Invalido):
    """Categoria de fallback (protegida) nao pode ser excluida nem desativada."""


class CategoriaInvalida(Invalido):
    """Nome/tipo de categoria invalido ou destino de `mover_para` invalido."""


class OrcamentoInvalido(Invalido):
    """Meta em categoria que nao e de saida, ou limite invalido."""


class ViolacaoIntegridade(Invalido):
    """Restricao do banco violada (CHECK, NOT NULL, ...); a mensagem nunca traz valores."""


# --------------------------------------------------------------------- registros


@dataclass(frozen=True, slots=True)
class Conta:
    """Conta bancaria. O numero completo nunca e guardado (RNF-06)."""

    id: int
    banco: str
    numero_mascarado: str | None
    apelido: str | None


@dataclass(frozen=True, slots=True)
class ContadoresImportacao:
    total: int = 0
    novas: int = 0
    duplicadas: int = 0
    possiveis_duplicatas: int = 0
    classificadas_por_regra: int = 0
    enfileiradas: int = 0


@dataclass(frozen=True, slots=True)
class Importacao:
    """Importacao de um arquivo (nunca guarda o nome do arquivo)."""

    id: int
    conta_id: int
    formato: str
    hash_arquivo: str
    contadores: ContadoresImportacao
    criada_em: datetime


@dataclass(frozen=True, slots=True)
class NovaTransacao:
    """Transacao a inserir (hashes calculados pela aplicacao, RF-03).

    Campos financeiros ficam fora do `repr` (evita vazamento em logs, RNF-01).
    """

    conta_id: int
    importacao_id: int
    formato: str
    data: date
    descricao: str = field(repr=False)
    descricao_hash: str = field(repr=False)
    descricao_regra: str = field(repr=False)
    valor_centavos: int = field(repr=False)
    hash_unico: str = field(repr=False)
    fitid: str | None = field(default=None, repr=False)
    possivel_duplicata: bool = False


@dataclass(frozen=True, slots=True)
class TransacaoRegistro:
    """Transacao como gravada no banco (inclui os campos de classificacao).

    Campos financeiros ficam fora do `repr` (RNF-01).
    """

    id: int
    conta_id: int
    importacao_id: int
    formato: str
    data: date
    descricao: str = field(repr=False)
    descricao_regra: str = field(repr=False)
    valor_centavos: int = field(repr=False)
    fitid: str | None = field(repr=False)
    categoria_id: int | None
    origem: Origem | None
    estado: Estado
    confianca: float | None
    sugestao_categoria_id: int | None
    possivel_duplicata: bool

    @property
    def sinal(self) -> Sinal:
        return Sinal.DEBITO if self.valor_centavos < 0 else Sinal.CREDITO

    def para_dominio(self) -> Transacao:
        return Transacao(
            id=self.id,
            conta_id=self.conta_id,
            data=self.data,
            descricao=self.descricao,
            valor_centavos=self.valor_centavos,
            categoria_id=self.categoria_id,
            origem=self.origem,
            estado=self.estado,
            possivel_duplicata=self.possivel_duplicata,
        )


@dataclass(frozen=True, slots=True)
class FiltroTransacoes:
    """Filtros de `GET /transacoes` (RF-04/RF-09). `mes` no formato `AAAA-MM`.

    `de`/`ate` (datas inclusivas, ambos opcionais) sao exclusivos com `mes` (RF-03).
    """

    mes: str | None = None
    de: date | None = None
    ate: date | None = None
    categoria_id: int | None = None
    estado: Estado | None = None
    sinal: Sinal | None = None
    busca: str | None = field(default=None, repr=False)
    conta_id: int | None = None
    possivel_duplicata: bool | None = None
    pagina: int = 1
    por_pagina: int = 50

    def __post_init__(self) -> None:
        if self.mes is not None and not _MES.match(self.mes):
            raise ValueError("mes deve estar no formato AAAA-MM")
        if self.mes is not None and (self.de is not None or self.ate is not None):
            raise ValueError("mes e exclusivo com de/ate")
        if self.de is not None and self.ate is not None and self.ate < self.de:
            raise ValueError("ate nao pode ser anterior a de")
        if not isinstance(self.pagina, int) or self.pagina < 1:
            raise ValueError("pagina deve ser >= 1")
        if not isinstance(self.por_pagina, int) or not 1 <= self.por_pagina <= MAX_POR_PAGINA:
            raise ValueError(f"por_pagina deve estar entre 1 e {MAX_POR_PAGINA}")


@dataclass(frozen=True, slots=True)
class SaldoInformado:
    id: int
    conta_id: int
    importacao_id: int
    data: date
    valor_centavos: int = field(repr=False)


@dataclass(frozen=True, slots=True)
class AgregadosDoMes:
    """Somas de um mes com transacoes (`mes` = `AAAA-MM`), sem nenhuma linha individual."""

    mes: str
    quantidade: int
    primeira_data: date
    ultima_data: date
    agregados: tuple[AgregadoMes, ...] = field(repr=False)


# ------------------------------------------------------------------- repositorios


class RepositorioContas(Protocol):
    def obter_ou_criar_conta(
        self, banco: str, numero_completo: str | None, apelido: str | None
    ) -> Conta:
        """Identidade = HMAC(segredo, banco|numero_completo); sem numero (CSV), pelo apelido.

        Com numero: se a conta existir sem apelido e `apelido` vier, o apelido e gravado.
        Sem numero: `apelido` e obrigatorio (ValueError). `ApelidoDuplicado` se o apelido
        ja pertencer a outra conta.
        """
        ...

    def obter_conta(self, conta_id: int) -> Conta | None: ...

    def listar_contas(self) -> list[Conta]: ...


class RepositorioImportacoes(Protocol):
    def criar_importacao(
        self,
        conta_id: int,
        formato: str,
        hash_arquivo: str,
        contadores: ContadoresImportacao | None = None,
    ) -> Importacao:
        """`ImportacaoDuplicada` se `hash_arquivo` ja existir."""
        ...

    def atualizar_contadores(
        self, importacao_id: int, contadores: ContadoresImportacao
    ) -> Importacao: ...

    def buscar_importacao_por_hash(self, hash_arquivo: str) -> Importacao | None: ...

    def obter_importacao(self, importacao_id: int) -> Importacao | None: ...

    def listar_importacoes(self) -> list[Importacao]:
        """Mais recentes primeiro."""
        ...

    def vincular(self, importacao_id: int, transacao_id: int) -> None:
        """Registra que a importacao conteve a transacao (idempotente)."""
        ...

    def excluir_importacao(self, importacao_id: int) -> int:
        """RF-10: apaga a importacao e seus vinculos; devolve quantas transacoes foram apagadas.

        Transacao contida tambem em outra importacao e mantida e passa a apontar para a
        importacao restante mais antiga.
        """
        ...


class RepositorioTransacoes(Protocol):
    def inserir_se_nova(self, nova: NovaTransacao) -> tuple[int, bool]:
        """Insere pela unicidade de `hash_unico`; devolve (id, nova?)."""
        ...

    def existe_em_outro_formato(
        self, conta_id: int, data: date, valor_centavos: int, formato: str
    ) -> bool: ...

    def obter(self, transacao_id: int) -> TransacaoRegistro | None: ...

    def por_ids(self, ids: Iterable[int]) -> list[TransacaoRegistro]:
        """Ordenado por id; ids inexistentes sao ignorados."""
        ...

    def listar(self, filtros: FiltroTransacoes) -> tuple[list[TransacaoRegistro], int]:
        """Pagina de transacoes (data desc, id desc) e o total que casa com os filtros."""
        ...

    def transacoes_do_mes(self, mes: str) -> list[Transacao]: ...

    def agregados_por_mes(self) -> list[AgregadosDoMes]:
        """Um item por mes com ao menos uma transacao, mais recente primeiro; dentro do
        mes, somas por (categoria, sinal); sem categoria primeiro."""
        ...

    def agregados_no_intervalo_por_mes(self, de: date, ate: date) -> list[DadosMes]:
        """Somas por (mes, categoria, sinal) das transacoes com `de <= data <= ate`, uma
        consulta agregada; so meses com transacao, em ordem cronologica."""
        ...

    def agregados_no_intervalo(self, de: date, ate: date) -> list[AgregadoMes]:
        """Somas por (categoria, sinal) do intervalo inclusivo, sem separar por mes."""
        ...

    def resumo_diario_consistente(self) -> bool:
        """Contagem e soma de `transacoes` batem com a pre-agregacao diaria (barato)."""
        ...

    def reconstruir_resumo_diario(self) -> None:
        """Recalcula a pre-agregacao diaria a partir de `transacoes` (atomico, idempotente)."""
        ...

    def maiores_saidas(self, de: date, ate: date, limite: int) -> list[Transacao]:
        """Os `limite` maiores debitos de gasto (sem categoria ou categoria `saida`) do
        intervalo, por valor absoluto desc, data desc, id desc."""
        ...

    def saidas_recorrentes_candidatas(self, de: date, ate: date) -> list[Transacao]:
        """Debitos do intervalo cuja descricao normalizada aparece em >= 3 debitos do intervalo
        (superconjunto barato para `detectar_recorrentes`; nao filtra categoria nem meses)."""
        ...

    def ids_por_estado(self, estados: Sequence[Estado]) -> list[int]: ...

    def ids_para_regra(self, padrao: str, sinal: Sinal) -> list[int]:
        """Transacoes do `sinal` cuja descricao normalizada contem `padrao` e cuja
        origem nao e `usuario` (candidatas a reaplicacao de regra, RF-06)."""
        ...

    def atualizar_categoria_condicional(
        self,
        transacao_id: int,
        categoria_id: int | None,
        origem: Origem | None,
        estado: Estado,
        confianca: float | None = None,
        sugestao_categoria_id: int | None = None,
    ) -> bool:
        """Grava so se `origem_categoria IS NULL` (RF-05.4). Devolve se gravou."""
        ...

    def atualizar_categoria_se_nao_usuario(
        self,
        transacao_id: int,
        categoria_id: int,
        origem: Origem,
        estado: Estado,
    ) -> bool:
        """Grava se a origem atual nao for `usuario` (aplicacao de regras)."""
        ...

    def atualizar_categoria(
        self,
        transacao_id: int,
        categoria_id: int,
        origem: Origem,
        estado: Estado,
    ) -> bool:
        """Grava incondicionalmente (correcao manual, `origem=usuario`)."""
        ...


class RepositorioCategorias(Protocol):
    def semear_padrao(self) -> int:
        """Cria as categorias padrao do usuario do escopo uma unica vez (por usuario);
        devolve quantas criou. Chamar na criacao de cada usuario."""
        ...

    def obter(self, categoria_id: int) -> Categoria | None: ...

    def obter_por_nome(self, nome: str) -> Categoria | None:
        """Busca ignorando maiusculas e acentos."""
        ...

    def listar(self, incluir_inativas: bool = False) -> list[Categoria]: ...

    def criar(self, nome: str, tipo: TipoCategoria) -> Categoria: ...

    def renomear(self, categoria_id: int, nome: str) -> Categoria: ...

    def ativar(self, categoria_id: int) -> Categoria: ...

    def desativar(self, categoria_id: int) -> Categoria: ...

    def definir_investimento(self, categoria_id: int, investimento: bool) -> Categoria:
        """`True` so em categoria neutra (senao `CategoriaInvalida`)."""
        ...

    def contar_em_uso(self, categoria_id: int) -> int: ...

    def excluir(self, categoria_id: int, mover_para: int | None = None) -> None:
        """Em uso sem `mover_para` -> `CategoriaEmUso`; protegida -> `CategoriaProtegida`."""
        ...


class RepositorioRegras(Protocol):
    def criar(self, padrao: str, sinal: Sinal, categoria_id: int) -> Regra: ...

    def criar_ou_atualizar(self, padrao: str, sinal: Sinal, categoria_id: int) -> Regra:
        """Upsert por (padrao, sinal): troca a categoria e reativa."""
        ...

    def obter(self, regra_id: int) -> Regra | None: ...

    def listar(self, apenas_ativas: bool = False) -> list[Regra]:
        """`apenas_ativas` filtra regras ativas cuja categoria tambem esta ativa."""
        ...

    def definir_ativa(self, regra_id: int, ativa: bool) -> Regra: ...

    def excluir(self, regra_id: int) -> None: ...


class RepositorioSaldos(Protocol):
    def inserir_saldo(
        self, conta_id: int, importacao_id: int, data: date, valor_centavos: int
    ) -> SaldoInformado: ...

    def ultimo_saldo_ate(self, conta_id: int, data: date) -> SaldoInformado | None: ...


class RepositorioOrcamentos(Protocol):
    def listar(self) -> list[Orcamento]: ...

    def definir(self, categoria_id: int, limite_centavos: int) -> Orcamento:
        """Upsert; so categoria `saida` (senao `OrcamentoInvalido`); inexistente -> 404."""
        ...

    def remover(self, categoria_id: int) -> None:
        """Sem meta -> `NaoEncontrado`."""
        ...


class UnidadeDeTrabalho(Protocol):
    """Agrupa os repositorios sobre a mesma conexao, com o escopo de UM usuario.

    Todos os repositorios financeiros (contas, importacoes, transacoes, categorias, regras,
    orcamentos, saldos e a fila de classificacao) so enxergam e gravam registros de
    `usuario_id`; ids de outro usuario se comportam como inexistentes (`NaoEncontrado`).
    `transacao()` torna atomico tudo o que for feito dentro do bloco (tudo ou nada);
    blocos aninhados viram savepoints. Cada metodo de escrita isolado ja e atomico.
    """

    usuario_id: int

    contas: RepositorioContas
    importacoes: RepositorioImportacoes
    transacoes: RepositorioTransacoes
    categorias: RepositorioCategorias
    orcamentos: RepositorioOrcamentos
    regras: RepositorioRegras
    saldos: RepositorioSaldos
    fila: Fila
    mercado: "RepositorioMercado"

    def transacao(self) -> AbstractContextManager[None]: ...

    def com_usuario(self, usuario_id: int) -> "UnidadeDeTrabalho":
        """Mesma conexao e transacao, com o escopo de outro usuario (uso do worker)."""
        ...
