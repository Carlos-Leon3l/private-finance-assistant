"""Porta de leitura de extratos (RF-01, RF-02): bytes do arquivo -> `ExtratoLido`.

Os leitores so interpretam o arquivo; deduplicacao, contas e gravacao ficam na
camada de aplicacao. Dinheiro sempre em centavos `int` (RNF-02).

Privacidade: as mensagens de `ExtratoInvalido`/`FormatoNaoSuportado` NUNCA
contem conteudo do arquivo (descricoes, valores, datas, numero de conta). Elas
trazem apenas o motivo, o numero da linha (1-based) e o nome da coluna do perfil.
"""

from dataclasses import dataclass
from datetime import date
from typing import Literal, Protocol

__all__ = [
    "ErroLeituraExtrato",
    "ExtratoInvalido",
    "ExtratoLido",
    "FormatoNaoSuportado",
    "LeitorExtrato",
    "LeitoresExtrato",
    "SaldoLido",
    "TransacaoLida",
]


@dataclass(frozen=True, slots=True)
class TransacaoLida:
    """Lancamento como veio do arquivo: negativo = debito, positivo = credito.

    `ordem` e a posicao (0-based) do lancamento no arquivo original.
    """

    data: date
    descricao: str
    valor_centavos: int
    fitid: str | None
    ordem: int

    def __post_init__(self) -> None:
        if not isinstance(self.valor_centavos, int) or isinstance(self.valor_centavos, bool):
            raise TypeError("valor_centavos deve ser int (centavos), nunca float")
        if type(self.data) is not date:
            raise TypeError("data deve ser datetime.date (nao datetime)")


@dataclass(frozen=True, slots=True)
class SaldoLido:
    """Saldo informado pelo banco (OFX `LEDGERBAL` ou coluna de saldo do CSV)."""

    data: date
    valor_centavos: int

    def __post_init__(self) -> None:
        if not isinstance(self.valor_centavos, int) or isinstance(self.valor_centavos, bool):
            raise TypeError("valor_centavos deve ser int (centavos), nunca float")
        if type(self.data) is not date:
            raise TypeError("data deve ser datetime.date (nao datetime)")


@dataclass(frozen=True, slots=True)
class ExtratoLido:
    """Resultado da leitura. `banco`/`numero_conta` sao None no CSV (nao identifica a conta)."""

    formato: Literal["ofx", "csv"]
    banco: str | None
    numero_conta: str | None
    transacoes: tuple[TransacaoLida, ...]
    saldos: tuple[SaldoLido, ...]


class ErroLeituraExtrato(ValueError):
    """Base dos erros de leitura de extrato (mensagens sem conteudo do arquivo)."""


class ExtratoInvalido(ErroLeituraExtrato):
    """Arquivo corrompido, inseguro ou com linha invalida.

    `linha` e o numero da linha (1-based) e `coluna` o nome da coluna (do perfil),
    quando se aplicam. `str()` nunca inclui conteudo do arquivo.
    """

    def __init__(self, motivo: str, linha: int | None = None, coluna: str | None = None):
        self.motivo = motivo
        self.linha = linha
        self.coluna = coluna
        super().__init__(motivo, linha, coluna)

    def __str__(self) -> str:
        local = []
        if self.linha is not None:
            local.append(f"linha {self.linha}")
        if self.coluna is not None:
            local.append(f"coluna {self.coluna!r}")
        return f"{self.motivo} ({', '.join(local)})" if local else self.motivo


class FormatoNaoSuportado(ErroLeituraExtrato):
    """Arquivo valido, mas de um tipo que a fase 1 nao importa (ex.: cartao de credito)."""

    def __init__(self, motivo: str):
        self.motivo = motivo
        super().__init__(motivo)

    def __str__(self) -> str:
        return self.motivo


class LeitorExtrato(Protocol):
    """Interpreta o conteudo bruto de um extrato."""

    def ler(self, conteudo: bytes) -> ExtratoLido:
        """Le `conteudo`; levanta `ExtratoInvalido` ou `FormatoNaoSuportado`."""
        ...


@dataclass(frozen=True, slots=True)
class LeitoresExtrato:
    """Leitores concretos entregues pela composicao (API/testes) ao caso de uso.

    A aplicacao conhece so este contrato; quem monta o app escolhe as implementacoes.
    `csv` e `None` quando nao ha perfil de colunas (CSV fica indisponivel).
    """

    ofx: LeitorExtrato
    csv: LeitorExtrato | None = None
