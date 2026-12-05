"""Fila de tarefas sobre SQLite (RF-07). Ver regras em `assistente.portas.fila`.

Escopo (Fase 3a, RF-10): a fila e criada para um usuario. Enfileirar classificacao so aceita
transacoes dele e grava `tarefas.usuario_id`; as consultas mostram as tarefas dele mais as
de mercado (`usuario_id` nulo, da casa). As operacoes do WORKER (reivindicar, concluir,
registrar falha, recuperar presas) sao globais de proposito: o worker atende todos os
usuarios e abre o repositorio com o escopo do dono de cada tarefa (`Tarefa.usuario_id`).
"""

import re
import sqlite3
from collections.abc import Iterable, Sequence
from datetime import datetime

from assistente.adaptadores.sqlite.conexao import Sessao, formatar_instante, ler_instante
from assistente.dominio.transacao import Estado
from assistente.portas.fila import (
    ESPERAS_ENTRE_TENTATIVAS,
    LIMITE_JSON_INVALIDO,
    LIMITE_PRESA,
    MAX_TENTATIVAS,
    TAMANHO_MAXIMO_LOTE,
    TIPO_CLASSIFICACAO,
    StatusTarefa,
    Tarefa,
    TarefaObsoleta,
    sanitizar_codigo_erro,
)

__all__ = ["FilaSqlite"]

_COLUNAS = (
    "id, tipo, status, tentativas, max_tentativas, proxima_tentativa_em, reivindicada_em,"
    " falhas_json_invalido, erro, criada_em, atualizada_em, usuario_id"
)
_ATIVOS = "('pendente', 'processando')"
_CODIGO_PRESA = "presa"
_CODIGO_JSON_INVALIDO = "json_invalido"
_TIPO_VALIDO = re.compile(r"[a-z0-9_]{1,40}", re.ASCII)


def _marcadores(n: int) -> str:
    return ",".join("?" * n)


def _validar_ids(transacao_ids: Iterable[int]) -> list[int]:
    ids: list[int] = []
    for i in transacao_ids:
        if not isinstance(i, int) or isinstance(i, bool):
            raise TypeError("transacao_ids deve conter apenas int")
        ids.append(i)
    return list(dict.fromkeys(ids))  # sem repetidos, preservando a ordem


class FilaSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @property
    def _conn(self) -> sqlite3.Connection:
        return self._s.conn

    # ------------------------------------------------------------- enfileirar

    def _ativos_entre(self, ids: Sequence[int]) -> set[int]:
        if not ids:
            return set()
        linhas = self._conn.execute(
            "SELECT DISTINCT ti.transacao_id FROM tarefa_itens ti"
            " JOIN tarefas t ON t.id = ti.tarefa_id"
            f" WHERE t.status IN {_ATIVOS} AND ti.transacao_id IN ({_marcadores(len(ids))})",
            tuple(ids),
        )
        return {r[0] for r in linhas}

    def _elegiveis(self, ids: Sequence[int]) -> list[int]:
        """Ids existentes, sem origem de categoria e fora de tarefas ativas (ordem preservada)."""
        livres: set[int] = set()
        for inicio in range(0, len(ids), 500):
            parte = ids[inicio : inicio + 500]
            livres |= {
                r[0]
                for r in self._conn.execute(
                    "SELECT id FROM transacoes WHERE usuario_id = ? AND origem_categoria IS NULL"
                    f" AND id IN ({_marcadores(len(parte))})",
                    (self._u, *parte),
                )
            }
            livres -= self._ativos_entre(parte)
        return [i for i in ids if i in livres]

    def _criar_tarefa(self, ids: Sequence[int], tipo: str) -> int:
        agora = self._s.agora_texto()
        (tarefa_id,) = self._conn.execute(
            "INSERT INTO tarefas (usuario_id, tipo, status, tentativas, max_tentativas,"
            " proxima_tentativa_em, criada_em, atualizada_em)"
            " VALUES (?, ?, 'pendente', 0, ?, ?, ?, ?) RETURNING id",
            (self._u, tipo, MAX_TENTATIVAS, agora, agora, agora),
        ).fetchone()
        self._conn.executemany(
            "INSERT INTO tarefa_itens (tarefa_id, transacao_id) VALUES (?, ?)",
            [(tarefa_id, i) for i in ids],
        )
        self._conn.execute(
            "UPDATE transacoes SET estado = ? WHERE usuario_id = ?"
            f" AND origem_categoria IS NULL AND id IN ({_marcadores(len(ids))})",
            (Estado.NA_FILA.value, self._u, *ids),
        )
        return tarefa_id

    def enfileirar_lote(
        self, transacao_ids: Iterable[int], tipo: str = TIPO_CLASSIFICACAO
    ) -> int | None:
        ids = _validar_ids(transacao_ids)
        if len(ids) > TAMANHO_MAXIMO_LOTE:
            raise ValueError(f"lote com mais de {TAMANHO_MAXIMO_LOTE} itens")
        with self._s.transacao():
            restantes = self._elegiveis(ids)
            if not restantes:
                return None
            return self._criar_tarefa(restantes, tipo)

    def enfileirar(self, transacao_ids: Iterable[int], tipo: str = TIPO_CLASSIFICACAO) -> list[int]:
        ids = _validar_ids(transacao_ids)
        criadas: list[int] = []
        with self._s.transacao():
            restantes = self._elegiveis(ids)
            for inicio in range(0, len(restantes), TAMANHO_MAXIMO_LOTE):
                lote = restantes[inicio : inicio + TAMANHO_MAXIMO_LOTE]
                criadas.append(self._criar_tarefa(lote, tipo))
        return criadas

    def enfileirar_tarefa(self, tipo: str) -> int:
        if not isinstance(tipo, str) or not _TIPO_VALIDO.fullmatch(tipo):
            raise ValueError("tipo de tarefa invalido")
        if tipo == TIPO_CLASSIFICACAO:
            raise ValueError("classificar exige itens; use enfileirar")
        # Tarefa sem itens (mercado) e da casa: `usuario_id` fica nulo.
        with self._s.transacao():  # BEGIN IMMEDIATE: consulta e insercao sob o mesmo lock
            existente = self._conn.execute(
                f"SELECT id FROM tarefas WHERE tipo = ? AND status IN {_ATIVOS}"
                " ORDER BY id LIMIT 1",
                (tipo,),
            ).fetchone()
            if existente is not None:
                return existente[0]
            agora = self._s.agora_texto()
            (tarefa_id,) = self._conn.execute(
                "INSERT INTO tarefas (tipo, status, tentativas, max_tentativas,"
                " proxima_tentativa_em, criada_em, atualizada_em)"
                " VALUES (?, 'pendente', 0, ?, ?, ?, ?) RETURNING id",
                (tipo, MAX_TENTATIVAS, agora, agora, agora),
            ).fetchone()
            return tarefa_id

    # ------------------------------------------------------------- reivindicar

    def reivindicar(self, tipo: str | None = None) -> Tarefa | None:
        # Global (worker): a tarefa devolvida traz `usuario_id`, o escopo do processamento.
        with self._s.transacao():  # BEGIN IMMEDIATE: le e escreve sob o mesmo lock
            agora = self._s.agora_texto()
            linha = self._conn.execute(
                "UPDATE tarefas SET status = 'processando', tentativas = tentativas + 1,"
                " reivindicada_em = :agora, atualizada_em = :agora"
                " WHERE id = (SELECT id FROM tarefas WHERE status = 'pendente'"
                "   AND proxima_tentativa_em <= :agora AND tentativas < max_tentativas"
                "   AND (:tipo IS NULL OR tipo = :tipo)"
                "   ORDER BY id LIMIT 1)"
                f" RETURNING {_COLUNAS}",
                {"agora": agora, "tipo": tipo},
            ).fetchone()
            if linha is None:
                return None
            return self._montar(linha, self._itens([linha["id"]])[linha["id"]])

    # ------------------------------------------------------------- resultados

    def _exigir_reivindicacao(self, tarefa: Tarefa) -> sqlite3.Row:
        """Confere que `tarefa` ainda esta `processando` com a mesma reivindicacao.

        `tentativas` e incrementado a cada reivindicacao, entao (id, tentativas,
        reivindicada_em) identifica uma reivindicacao unica. Chamar dentro da transacao.
        """
        if tarefa.reivindicada_em is None:
            raise TarefaObsoleta("tarefa nao foi reivindicada")
        linha = self._conn.execute(
            "SELECT tentativas, max_tentativas, falhas_json_invalido FROM tarefas"
            " WHERE id = ? AND status = 'processando' AND tentativas = ?"
            " AND reivindicada_em = ?",
            (tarefa.id, tarefa.tentativas, formatar_instante(tarefa.reivindicada_em)),
        ).fetchone()
        if linha is None:
            raise TarefaObsoleta("reivindicacao da tarefa nao vale mais")
        return linha

    def _devolver_itens(self, tarefa_ids: Sequence[int], estado: Estado) -> None:
        """Itens ainda `na_fila` e sem origem voltam a `estado` (nao toca regra/usuario)."""
        if not tarefa_ids:
            return
        self._conn.execute(
            "UPDATE transacoes SET estado = ?"
            " WHERE estado = 'na_fila' AND origem_categoria IS NULL AND id IN ("
            "   SELECT transacao_id FROM tarefa_itens"
            f"   WHERE tarefa_id IN ({_marcadores(len(tarefa_ids))}))",
            (estado.value, *tarefa_ids),
        )

    def _falhar(self, tarefa_ids: Sequence[int], codigo: str) -> None:
        if not tarefa_ids:
            return
        self._conn.execute(
            "UPDATE tarefas SET status = 'falhou', erro = ?, atualizada_em = ?"
            f" WHERE id IN ({_marcadores(len(tarefa_ids))})",
            (codigo, self._s.agora_texto(), *tarefa_ids),
        )
        self._devolver_itens(tarefa_ids, Estado.SEM_CATEGORIA)

    def _reagendar(self, tarefa_id: int, quando: datetime, codigo: str, **extra: int) -> None:
        sets = "".join(f", {coluna} = :{coluna}" for coluna in extra)
        self._conn.execute(
            "UPDATE tarefas SET status = 'pendente', reivindicada_em = NULL,"
            f" proxima_tentativa_em = :quando, erro = :erro, atualizada_em = :agora{sets}"
            " WHERE id = :id",
            {
                "quando": formatar_instante(quando),
                "erro": codigo,
                "agora": self._s.agora_texto(),
                "id": tarefa_id,
                **extra,
            },
        )

    def concluir(self, tarefa: Tarefa) -> None:
        with self._s.transacao():
            self._exigir_reivindicacao(tarefa)
            self._conn.execute(
                "UPDATE tarefas SET status = 'concluida', erro = NULL, atualizada_em = ?"
                " WHERE id = ?",
                (self._s.agora_texto(), tarefa.id),
            )

    def registrar_falha(
        self, tarefa: Tarefa, codigo: str, *, definitiva: bool = False
    ) -> StatusTarefa:
        codigo_seguro = sanitizar_codigo_erro(codigo)
        tarefa_id = tarefa.id
        with self._s.transacao():
            atual = self._exigir_reivindicacao(tarefa)
            tentativas = atual["tentativas"]
            if definitiva or tentativas >= atual["max_tentativas"]:
                self._falhar([tarefa_id], codigo_seguro)
                return StatusTarefa.FALHOU
            indice = min(max(tentativas - 1, 0), len(ESPERAS_ENTRE_TENTATIVAS) - 1)
            self._reagendar(
                tarefa_id, self._s.agora() + ESPERAS_ENTRE_TENTATIVAS[indice], codigo_seguro
            )
            return StatusTarefa.PENDENTE

    def registrar_json_invalido(self, tarefa: Tarefa) -> StatusTarefa:
        tarefa_id = tarefa.id
        with self._s.transacao():
            atual = self._exigir_reivindicacao(tarefa)
            falhas = atual["falhas_json_invalido"] + 1
            sem_tentativas = atual["tentativas"] >= atual["max_tentativas"]
            if falhas >= LIMITE_JSON_INVALIDO or sem_tentativas:
                self._conn.execute(
                    "UPDATE tarefas SET status = 'concluida', falhas_json_invalido = ?,"
                    " erro = ?, atualizada_em = ? WHERE id = ?",
                    (falhas, _CODIGO_JSON_INVALIDO, self._s.agora_texto(), tarefa_id),
                )
                self._devolver_itens([tarefa_id], Estado.PENDENTE_REVISAO)
                return StatusTarefa.CONCLUIDA
            self._reagendar(
                tarefa_id, self._s.agora(), _CODIGO_JSON_INVALIDO, falhas_json_invalido=falhas
            )
            return StatusTarefa.PENDENTE

    def recuperar_presas(self, agora: datetime | None = None) -> int:
        instante = agora if agora is not None else self._s.agora()
        limite = formatar_instante(instante - LIMITE_PRESA)
        with self._s.transacao():
            presas = self._conn.execute(
                "SELECT id, tentativas, max_tentativas FROM tarefas"
                " WHERE status = 'processando' AND reivindicada_em < ?",
                (limite,),
            ).fetchall()
            esgotadas = [r["id"] for r in presas if r["tentativas"] >= r["max_tentativas"]]
            for r in presas:
                if r["tentativas"] < r["max_tentativas"]:
                    self._reagendar(r["id"], instante, _CODIGO_PRESA)
            self._falhar(esgotadas, _CODIGO_PRESA)
        return len(presas)

    # ---------------------------------------------------------------- consultas

    def ids_em_tarefas_ativas(self) -> set[int]:
        linhas = self._conn.execute(
            "SELECT DISTINCT ti.transacao_id FROM tarefa_itens ti"
            " JOIN tarefas t ON t.id = ti.tarefa_id"
            f" WHERE t.usuario_id = ? AND t.status IN {_ATIVOS}",
            (self._u,),
        )
        return {r[0] for r in linhas}

    def _itens(self, tarefa_ids: Sequence[int]) -> dict[int, tuple[int, ...]]:
        itens: dict[int, list[int]] = {i: [] for i in tarefa_ids}
        for inicio in range(0, len(tarefa_ids), 500):
            parte = tarefa_ids[inicio : inicio + 500]
            for r in self._conn.execute(
                "SELECT tarefa_id, transacao_id FROM tarefa_itens"
                f" WHERE tarefa_id IN ({_marcadores(len(parte))})"
                " ORDER BY tarefa_id, transacao_id",
                tuple(parte),
            ):
                itens[r[0]].append(r[1])
        return {k: tuple(v) for k, v in itens.items()}

    @staticmethod
    def _montar(linha: sqlite3.Row, itens: tuple[int, ...]) -> Tarefa:
        reivindicada = linha["reivindicada_em"]
        return Tarefa(
            id=linha["id"],
            tipo=linha["tipo"],
            status=StatusTarefa(linha["status"]),
            tentativas=linha["tentativas"],
            max_tentativas=linha["max_tentativas"],
            proxima_tentativa_em=ler_instante(linha["proxima_tentativa_em"]),
            reivindicada_em=ler_instante(reivindicada) if reivindicada else None,
            falhas_json_invalido=linha["falhas_json_invalido"],
            erro=linha["erro"],
            itens=itens,
            criada_em=ler_instante(linha["criada_em"]),
            atualizada_em=ler_instante(linha["atualizada_em"]),
            usuario_id=linha["usuario_id"],
        )

    def obter_tarefa(self, tarefa_id: int) -> Tarefa | None:
        linha = self._conn.execute(
            # Visiveis ao usuario: as dele e as de mercado (da casa, `usuario_id` nulo).
            f"SELECT {_COLUNAS} FROM tarefas"
            " WHERE id = :id AND (usuario_id = :usuario OR usuario_id IS NULL)",
            {"id": tarefa_id, "usuario": self._u},
        ).fetchone()
        if linha is None:
            return None
        return self._montar(linha, self._itens([tarefa_id])[tarefa_id])

    def listar_tarefas(
        self, status: StatusTarefa | None = None, tipo: str | None = None
    ) -> list[Tarefa]:
        linhas = self._conn.execute(
            f"SELECT {_COLUNAS} FROM tarefas WHERE (usuario_id = :usuario OR usuario_id IS NULL)"
            " AND (:status IS NULL OR status = :status) AND (:tipo IS NULL OR tipo = :tipo)"
            " ORDER BY id",
            {
                "usuario": self._u,
                "status": None if status is None else StatusTarefa(status).value,
                "tipo": tipo,
            },
        ).fetchall()
        itens = self._itens([r["id"] for r in linhas])
        return [self._montar(r, itens[r["id"]]) for r in linhas]

    def contar_tarefas(self, status: StatusTarefa | None = None) -> int:
        (n,) = self._conn.execute(
            "SELECT count(*) FROM tarefas WHERE (usuario_id = :usuario OR usuario_id IS NULL)"
            " AND (:status IS NULL OR status = :status)",
            {"usuario": self._u, "status": None if status is None else StatusTarefa(status).value},
        ).fetchone()
        return n

    def limpar_falhas_resolvidas(self) -> int:
        with self._s.transacao():
            cursor = self._conn.execute(
                "DELETE FROM tarefas"
                " WHERE usuario_id = ? AND status = 'falhou'"
                "   AND NOT EXISTS ("
                "     SELECT 1 FROM tarefa_itens ti"
                "     JOIN transacoes tr ON tr.id = ti.transacao_id"
                "     WHERE ti.tarefa_id = tarefas.id AND tr.estado = 'sem_categoria'"
                "   )",
                (self._u,),
            )
            return cursor.rowcount
