"""Porta da fila de tarefas de classificacao (RF-07).

Regras da fila:
- reivindicacao atomica de uma tarefa por vez, que incrementa `tentativas` e
  registra `reivindicada_em`;
- `MAX_TENTATIVAS` (3) no total, com esperas de 30 s e 2 min entre elas; na
  ultima falha a tarefa vai para `falhou` e seus itens voltam a `sem_categoria`;
- tarefa em `processando` reivindicada ha mais de `LIMITE_PRESA` (10 min) volta
  para `pendente` se `tentativas < MAX_TENTATIVAS`, senao `falhou`;
- JSON invalido da IA: 1 nova tentativa; persistindo (`LIMITE_JSON_INVALIDO`
  falhas), os itens vao para `pendente_revisao` e a tarefa fica `concluida`.

`tarefas.erro` guarda apenas um CODIGO sanitizado (ex.: `timeout`, `http_503`,
`json_invalido`, `excecao:timeouterror`), nunca texto livre (RNF-01).
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from typing import Protocol

__all__ = [
    "CODIGO_ERRO_INVALIDO",
    "ESPERAS_ENTRE_TENTATIVAS",
    "LIMITE_JSON_INVALIDO",
    "LIMITE_PRESA",
    "MAX_TENTATIVAS",
    "STATUS_ATIVOS",
    "TAMANHO_MAXIMO_CODIGO_ERRO",
    "TAMANHO_MAXIMO_LOTE",
    "TIPO_CLASSIFICACAO",
    "TIPO_COLETAR_MERCADO",
    "Fila",
    "StatusTarefa",
    "Tarefa",
    "TarefaObsoleta",
    "sanitizar_codigo_erro",
]

TIPO_CLASSIFICACAO = "classificar"
TIPO_COLETAR_MERCADO = "coletar_mercado"
MAX_TENTATIVAS = 3
ESPERAS_ENTRE_TENTATIVAS: tuple[timedelta, ...] = (timedelta(seconds=30), timedelta(minutes=2))
LIMITE_PRESA = timedelta(minutes=10)
LIMITE_JSON_INVALIDO = 2
TAMANHO_MAXIMO_LOTE = 10
TAMANHO_MAXIMO_CODIGO_ERRO = 40
CODIGO_ERRO_INVALIDO = "codigo_invalido"

_CODIGO_VALIDO = re.compile(r"[a-z0-9_:]+", re.ASCII)


class StatusTarefa(StrEnum):
    PENDENTE = "pendente"
    PROCESSANDO = "processando"
    CONCLUIDA = "concluida"
    FALHOU = "falhou"


STATUS_ATIVOS: tuple[StatusTarefa, ...] = (StatusTarefa.PENDENTE, StatusTarefa.PROCESSANDO)


class TarefaObsoleta(RuntimeError):
    """A reivindicacao informada nao vale mais (tarefa ja concluida/falhou, devolvida por
    `recuperar_presas` ou reivindicada de novo por outro worker). Nada foi alterado;
    o worker deve descartar o resultado."""


def sanitizar_codigo_erro(codigo: str) -> str:
    """Reduz `codigo` a um codigo seguro: `[a-z0-9_:]+`, no maximo 40 caracteres.

    Converte para minusculas; qualquer outro caractere (espaco, digito de valor
    com virgula, acento, ...) indica texto livre e o resultado vira
    `codigo_invalido` - nunca tentamos "aproveitar" texto livre (privacidade).
    """
    if not isinstance(codigo, str):
        return CODIGO_ERRO_INVALIDO
    minusculo = codigo.strip().lower()
    if not _CODIGO_VALIDO.fullmatch(minusculo):
        return CODIGO_ERRO_INVALIDO
    return minusculo[:TAMANHO_MAXIMO_CODIGO_ERRO]


@dataclass(frozen=True, slots=True)
class Tarefa:
    id: int
    tipo: str
    status: StatusTarefa
    tentativas: int
    max_tentativas: int
    proxima_tentativa_em: datetime
    reivindicada_em: datetime | None
    falhas_json_invalido: int
    erro: str | None
    itens: tuple[int, ...]
    criada_em: datetime
    atualizada_em: datetime
    # Dono (classificacao: o usuario das transacoes); nulo = tarefa da casa (mercado).
    usuario_id: int | None = None


class Fila(Protocol):
    """Os metodos de resultado (`concluir`, `registrar_falha`, `registrar_json_invalido`)
    recebem a `Tarefa` devolvida por `reivindicar`: so agem se ela ainda estiver
    `processando` com a MESMA reivindicacao (`tentativas` + `reivindicada_em`);
    caso contrario levantam `TarefaObsoleta` sem alterar nada."""

    def enfileirar_lote(
        self, transacao_ids: Iterable[int], tipo: str = TIPO_CLASSIFICACAO
    ) -> int | None:
        """Cria UMA tarefa (ate `TAMANHO_MAXIMO_LOTE` itens) e marca as transacoes `na_fila`.

        A tarefa e do usuario do escopo e so aceita transacoes dele (as de outro usuario
        sao ignoradas como inexistentes).

        So entram transacoes existentes com `origem_categoria IS NULL` e que nao estejam
        em tarefa `pendente`/`processando`; as demais sao ignoradas (estado inalterado).
        Se nao sobrar nenhuma, nada e criado e devolve None.
        """
        ...

    def enfileirar(self, transacao_ids: Iterable[int], tipo: str = TIPO_CLASSIFICACAO) -> list[int]:
        """Como `enfileirar_lote`, em lotes de ate `TAMANHO_MAXIMO_LOTE`; devolve as tarefas."""
        ...

    def enfileirar_tarefa(self, tipo: str) -> int:
        """Cria uma tarefa SEM itens do `tipo` (ex.: `coletar_mercado`) e devolve o id.

        Idempotente: se ja houver tarefa desse tipo `pendente`/`processando`, devolve o id
        dela sem criar outra. `classificar` nao e aceito (exige itens: use `enfileirar`).
        `tipo` invalido (fora de `[a-z0-9_]`, ate 40) -> `ValueError`.
        """
        ...

    def reivindicar(self, tipo: str | None = None) -> Tarefa | None:
        """Reivindica atomicamente a proxima tarefa `pendente` cujo horario ja chegou.

        Global (worker): considera as tarefas de TODOS os usuarios; `Tarefa.usuario_id`
        diz com qual escopo processa-la.

        `tipo` (opcional) restringe a busca a esse tipo de tarefa."""
        ...

    def concluir(self, tarefa: Tarefa) -> None: ...

    def registrar_falha(
        self, tarefa: Tarefa, codigo: str, *, definitiva: bool = False
    ) -> StatusTarefa:
        """Falha transitoria (rede/timeout/5xx): agenda nova tentativa ou marca `falhou`.

        `definitiva=True` (ex.: tipo desconhecido, fontes nao configuradas): vai direto a
        `falhou`, sem novas tentativas."""
        ...

    def registrar_json_invalido(self, tarefa: Tarefa) -> StatusTarefa:
        """Resposta da IA sem JSON valido: 1 nova tentativa; na 2a, itens -> `pendente_revisao`."""
        ...

    def recuperar_presas(self, agora: datetime | None = None) -> int:
        """Devolve a `pendente` (ou `falhou`) tarefas presas em `processando` ha > 10 min."""
        ...

    def ids_em_tarefas_ativas(self) -> set[int]:
        """Transacoes em tarefas ativas do usuario do escopo."""
        ...

    def obter_tarefa(self, tarefa_id: int) -> Tarefa | None:
        """Tarefa do usuario do escopo ou de mercado (da casa); de outro usuario -> None."""
        ...

    def listar_tarefas(
        self, status: StatusTarefa | None = None, tipo: str | None = None
    ) -> list[Tarefa]:
        """Tarefas do usuario e as de mercado, em ordem de id; `status`/`tipo` filtram."""
        ...

    def contar_tarefas(self, status: StatusTarefa | None = None) -> int:
        """Conta as tarefas do usuario e as de mercado."""
        ...

    def limpar_falhas_resolvidas(self) -> int:
        """Remove tarefas `falhou` do usuario cujos itens nao estao mais em `sem_categoria`."""
        ...
