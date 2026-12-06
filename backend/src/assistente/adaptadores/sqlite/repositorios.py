"""Repositorios SQLite (implementam `assistente.portas.repositorio`) e `BancoSqlite`.

Escopo por usuario (Fase 3a, RF-09): cada repositorio e criado para UM `usuario_id`. Todo
SELECT/UPDATE/DELETE sobre tabela com escopo filtra por ele e todo INSERT o grava; ids de
outro usuario se comportam como inexistentes (`None`/`NaoEncontrado`). `orcamentos` e
`saldos_informados` nao tem a coluna: o escopo vem do JOIN com `categorias`/`contas`.
O teste estatico `tests/unit/test_escopo_sql.py` confere isso em todo o SQL deste modulo.
"""

import hashlib
import hmac
import logging
import re
import sqlite3
from collections.abc import Iterable, Sequence
from contextlib import AbstractContextManager
from datetime import date
from itertools import groupby
from pathlib import Path

from assistente.adaptadores.sqlite.conexao import (
    Relogio,
    Sessao,
    agora_utc,
    aplicar_migracoes,
    carregar_segredo,
    conectar,
    ler_instante,
)
from assistente.adaptadores.sqlite.fila import FilaSqlite
from assistente.adaptadores.sqlite.mercado import MercadoSqlite
from assistente.config import Config
from assistente.dominio.analise import DadosMes
from assistente.dominio.categoria import CATEGORIAS_PADRAO, Categoria, TipoCategoria
from assistente.dominio.metricas import AgregadoMes
from assistente.dominio.normalizacao import normalizar_para_hash_v1
from assistente.dominio.orcamento import Orcamento
from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Estado, Origem, Sinal, Transacao
from assistente.portas.acesso import USUARIO_INICIAL
from assistente.portas.repositorio import (
    FORMATOS,
    AgregadosDoMes,
    ApelidoDuplicado,
    CategoriaEmUso,
    CategoriaInvalida,
    CategoriaProtegida,
    Conta,
    ContadoresImportacao,
    ErroRepositorio,
    FiltroTransacoes,
    Importacao,
    ImportacaoDuplicada,
    NaoEncontrado,
    NomeDuplicado,
    NovaTransacao,
    OrcamentoInvalido,
    RegraDuplicada,
    SaldoInformado,
    TransacaoRegistro,
    ViolacaoIntegridade,
)

__all__ = [
    "BancoSqlite",
    "CategoriasSqlite",
    "OrcamentosSqlite",
    "ContasSqlite",
    "ImportacoesSqlite",
    "RegrasSqlite",
    "SaldosSqlite",
    "TransacoesSqlite",
    "abrir_banco",
    "abrir_banco_da_config",
]

LOG = logging.getLogger(__name__)
SEED_CATEGORIAS = "categorias_padrao_v1"
TAMANHO_MAXIMO_NOME_CATEGORIA = 60
_LOTE_IN = 500


def _exigir_usuario(usuario_id: object) -> int:
    if not isinstance(usuario_id, int) or isinstance(usuario_id, bool) or usuario_id < 1:
        raise ValueError("usuario_id deve ser um id inteiro positivo")
    return usuario_id


# Debito que e gasto: sem categoria ou em categoria do tipo `saida` (neutras/entradas fora).
_GASTO = (
    "(categoria_id IS NULL OR categoria_id IN (SELECT id FROM categorias WHERE tipo = 'saida'))"
)


_APELIDO_USADO = "apelido ja usado por outra conta"
_NOME_USADO = "ja existe categoria com esse nome"
_UNICIDADE = ("SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_PRIMARYKEY")


def _traduzir(
    erro: sqlite3.IntegrityError,
    *,
    unico: ErroRepositorio | None = None,
    fk: ErroRepositorio | None = None,
) -> ErroRepositorio:
    """Mapeia so UNIQUE -> `unico` e FOREIGN KEY -> `fk`; o resto (CHECK, NOT NULL, ...)
    vira `ViolacaoIntegridade` generica, sem o texto do SQLite (que pode citar valores)."""
    nome = getattr(erro, "sqlite_errorname", "")
    if unico is not None and nome in _UNICIDADE:
        return unico
    if fk is not None and nome == "SQLITE_CONSTRAINT_FOREIGNKEY":
        return fk
    return ViolacaoIntegridade("violacao de integridade do banco")


def _marcadores(n: int) -> str:
    return ",".join("?" * n)


def _exigir_centavos(valor: object) -> int:
    if not isinstance(valor, int) or isinstance(valor, bool):
        raise TypeError("valor_centavos deve ser int (centavos), nunca float")
    return valor


def _exigir_data(valor: object) -> str:
    if type(valor) is not date:
        raise TypeError("data deve ser datetime.date (nao datetime)")
    return valor.isoformat()


def _exigir_formato(formato: str) -> str:
    if formato not in FORMATOS:
        raise ValueError("formato deve ser 'ofx' ou 'csv'")
    return formato


def _limites_mes(mes: str) -> tuple[str, str]:
    ano, numero = int(mes[:4]), int(mes[5:7])
    inicio = date(ano, numero, 1)
    fim = date(ano + 1, 1, 1) if numero == 12 else date(ano, numero + 1, 1)
    return inicio.isoformat(), fim.isoformat()


def _escapar_like(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


# -------------------------------------------------------------------------- contas


class ContasSqlite:
    def __init__(self, sessao: Sessao, segredo: bytes, usuario_id: int) -> None:
        self._s = sessao
        self._segredo = segredo
        self._u = usuario_id

    def _chave(self, mensagem: str) -> str:
        return hmac.new(self._segredo, mensagem.encode("utf-8"), hashlib.sha256).hexdigest()

    @staticmethod
    def _montar(linha: sqlite3.Row) -> Conta:
        return Conta(
            id=linha["id"],
            banco=linha["banco"],
            numero_mascarado=linha["numero_mascarado"],
            apelido=linha["apelido"],
        )

    def _por(self, coluna: str, valor: object) -> sqlite3.Row | None:
        return self._s.conn.execute(
            "SELECT id, banco, numero_mascarado, apelido FROM contas"
            f" WHERE usuario_id = ? AND {coluna} = ?",  # coluna fixa (nunca vem do usuario)
            (self._u, valor),
        ).fetchone()

    def _inserir(self, chave: str, banco: str, mascarado: str | None, apelido: str | None) -> None:
        try:
            self._s.conn.execute(
                "INSERT INTO contas (usuario_id, chave, banco, numero_mascarado, apelido,"
                " criada_em) VALUES (?, ?, ?, ?, ?, ?)"
                " ON CONFLICT (usuario_id, chave) DO NOTHING",
                (self._u, chave, banco, mascarado, apelido, self._s.agora_texto()),
            )
        except sqlite3.IntegrityError as erro:
            raise _traduzir(erro, unico=ApelidoDuplicado(_APELIDO_USADO)) from None

    def obter_ou_criar_conta(
        self, banco: str, numero_completo: str | None, apelido: str | None
    ) -> Conta:
        banco_limpo = (banco or "").strip()
        apelido_limpo = (apelido or "").strip() or None
        numero = re.sub(r"[^0-9A-Za-z]", "", numero_completo or "").upper()

        with self._s.transacao():
            if not numero:
                if apelido_limpo is None:
                    raise ValueError("conta sem numero exige apelido")
                existente = self._por("apelido", apelido_limpo)
                if existente is not None:
                    return self._montar(existente)
                chave = self._chave(f"apelido|{normalizar_para_hash_v1(apelido_limpo)}")
                self._inserir(chave, banco_limpo, None, apelido_limpo)
                return self._montar(self._por("chave", chave))

            chave = self._chave(f"{normalizar_para_hash_v1(banco_limpo)}|{numero}")
            digitos = re.sub(r"\D", "", numero)
            self._inserir(chave, banco_limpo, digitos[-4:] or None, apelido_limpo)
            conta = self._montar(self._por("chave", chave))
            if apelido_limpo is not None and conta.apelido is None:
                try:
                    self._s.conn.execute(
                        "UPDATE contas SET apelido = ? WHERE id = ? AND usuario_id = ?",
                        (apelido_limpo, conta.id, self._u),
                    )
                except sqlite3.IntegrityError as erro:
                    raise _traduzir(erro, unico=ApelidoDuplicado(_APELIDO_USADO)) from None
                conta = self._montar(self._por("id", conta.id))
            return conta

    def obter_conta(self, conta_id: int) -> Conta | None:
        linha = self._por("id", conta_id)
        return self._montar(linha) if linha is not None else None

    def listar_contas(self) -> list[Conta]:
        linhas = self._s.conn.execute(
            "SELECT id, banco, numero_mascarado, apelido FROM contas"
            " WHERE usuario_id = ? ORDER BY id",
            (self._u,),
        )
        return [self._montar(r) for r in linhas]


# --------------------------------------------------------------------- importacoes

_COLUNAS_IMPORTACAO = (
    "id, conta_id, formato, hash_arquivo, total, novas, duplicadas, possiveis_duplicatas,"
    " classificadas_por_regra, enfileiradas, criada_em"
)


class ImportacoesSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @staticmethod
    def _montar(linha: sqlite3.Row) -> Importacao:
        return Importacao(
            id=linha["id"],
            conta_id=linha["conta_id"],
            formato=linha["formato"],
            hash_arquivo=linha["hash_arquivo"],
            contadores=ContadoresImportacao(
                total=linha["total"],
                novas=linha["novas"],
                duplicadas=linha["duplicadas"],
                possiveis_duplicatas=linha["possiveis_duplicatas"],
                classificadas_por_regra=linha["classificadas_por_regra"],
                enfileiradas=linha["enfileiradas"],
            ),
            criada_em=ler_instante(linha["criada_em"]),
        )

    def criar_importacao(
        self,
        conta_id: int,
        formato: str,
        hash_arquivo: str,
        contadores: ContadoresImportacao | None = None,
    ) -> Importacao:
        c = contadores or ContadoresImportacao()
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO importacoes (usuario_id, conta_id, formato, hash_arquivo, total,"
                    " novas, duplicadas, possiveis_duplicatas, classificadas_por_regra,"
                    " enfileiradas, criada_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                    f" RETURNING {_COLUNAS_IMPORTACAO}",
                    (
                        self._u,
                        conta_id,
                        _exigir_formato(formato),
                        hash_arquivo,
                        c.total,
                        c.novas,
                        c.duplicadas,
                        c.possiveis_duplicatas,
                        c.classificadas_por_regra,
                        c.enfileiradas,
                        self._s.agora_texto(),
                    ),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _traduzir(
                    erro,
                    unico=ImportacaoDuplicada("arquivo ja importado"),
                    fk=NaoEncontrado("conta inexistente"),
                ) from None
        return self._montar(linha)

    def atualizar_contadores(
        self, importacao_id: int, contadores: ContadoresImportacao
    ) -> Importacao:
        c = contadores
        try:
            linha = self._s.conn.execute(
                "UPDATE importacoes SET total = ?, novas = ?, duplicadas = ?,"
                " possiveis_duplicatas = ?, classificadas_por_regra = ?, enfileiradas = ?"
                f" WHERE id = ? AND usuario_id = ? RETURNING {_COLUNAS_IMPORTACAO}",
                (
                    c.total,
                    c.novas,
                    c.duplicadas,
                    c.possiveis_duplicatas,
                    c.classificadas_por_regra,
                    c.enfileiradas,
                    importacao_id,
                    self._u,
                ),
            ).fetchone()
        except sqlite3.IntegrityError as erro:
            raise _traduzir(erro) from None
        if linha is None:
            raise NaoEncontrado("importacao inexistente")
        return self._montar(linha)

    def buscar_importacao_por_hash(self, hash_arquivo: str) -> Importacao | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_IMPORTACAO} FROM importacoes"
            " WHERE usuario_id = ? AND hash_arquivo = ?",
            (self._u, hash_arquivo),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def obter_importacao(self, importacao_id: int) -> Importacao | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_IMPORTACAO} FROM importacoes WHERE id = ? AND usuario_id = ?",
            (importacao_id, self._u),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def listar_importacoes(self) -> list[Importacao]:
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_IMPORTACAO} FROM importacoes WHERE usuario_id = ? ORDER BY id DESC",
            (self._u,),
        )
        return [self._montar(r) for r in linhas]

    def vincular(self, importacao_id: int, transacao_id: int) -> None:
        # `importacao_transacoes` nao tem escopo: confere que as duas pontas sao do usuario.
        if not self._s.conn.execute(
            "SELECT 1 FROM importacoes i JOIN transacoes t ON t.usuario_id = i.usuario_id"
            " WHERE i.usuario_id = ? AND i.id = ? AND t.id = ?",
            (self._u, importacao_id, transacao_id),
        ).fetchone():
            raise NaoEncontrado("importacao ou transacao inexistente")
        try:
            self._s.conn.execute(
                "INSERT INTO importacao_transacoes (importacao_id, transacao_id) VALUES (?, ?)"
                " ON CONFLICT DO NOTHING",
                (importacao_id, transacao_id),
            )
        except sqlite3.IntegrityError as erro:
            raise _traduzir(erro, fk=NaoEncontrado("importacao ou transacao inexistente")) from None

    def excluir_importacao(self, importacao_id: int) -> int:
        conn = self._s.conn
        with self._s.transacao():
            if self.obter_importacao(importacao_id) is None:
                raise NaoEncontrado("importacao inexistente")
            conn.execute(
                "DELETE FROM importacao_transacoes WHERE importacao_id = ?", (importacao_id,)
            )
            # Mantidas por outra importacao: passam para a restante mais antiga.
            conn.execute(
                "UPDATE transacoes SET importacao_id = ("
                "   SELECT min(it.importacao_id) FROM importacao_transacoes it"
                "   WHERE it.transacao_id = transacoes.id)"
                " WHERE usuario_id = ? AND importacao_id = ? AND EXISTS ("
                "   SELECT 1 FROM importacao_transacoes it WHERE it.transacao_id = transacoes.id)",
                (self._u, importacao_id),
            )
            apagadas = conn.execute(
                "DELETE FROM transacoes WHERE usuario_id = ? AND importacao_id = ?",
                (self._u, importacao_id),
            ).rowcount
            # Classificacoes do usuario que ficaram sem itens (as de mercado nao tem itens).
            conn.execute(
                "DELETE FROM tarefas WHERE usuario_id = ? AND status = 'pendente'"
                " AND NOT EXISTS (SELECT 1 FROM tarefa_itens ti WHERE ti.tarefa_id = tarefas.id)",
                (self._u,),
            )
            conn.execute(
                "DELETE FROM importacoes WHERE id = ? AND usuario_id = ?", (importacao_id, self._u)
            )
        return apagadas


# ---------------------------------------------------------------------- transacoes

_COLUNAS_TRANSACAO = (
    "id, conta_id, importacao_id, formato, data, descricao, descricao_regra, valor_centavos,"
    " fitid, categoria_id, origem_categoria, estado, confianca, sugestao_categoria_id,"
    " possivel_duplicata"
)


class TransacoesSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @staticmethod
    def _montar(linha: sqlite3.Row) -> TransacaoRegistro:
        origem = linha["origem_categoria"]
        return TransacaoRegistro(
            id=linha["id"],
            conta_id=linha["conta_id"],
            importacao_id=linha["importacao_id"],
            formato=linha["formato"],
            data=date.fromisoformat(linha["data"]),
            descricao=linha["descricao"],
            descricao_regra=linha["descricao_regra"],
            valor_centavos=linha["valor_centavos"],
            fitid=linha["fitid"],
            categoria_id=linha["categoria_id"],
            origem=Origem(origem) if origem is not None else None,
            estado=Estado(linha["estado"]),
            confianca=linha["confianca"],
            sugestao_categoria_id=linha["sugestao_categoria_id"],
            possivel_duplicata=bool(linha["possivel_duplicata"]),
        )

    def inserir_se_nova(self, nova: NovaTransacao) -> tuple[int, bool]:
        conn = self._s.conn
        with self._s.transacao():
            try:
                linha = conn.execute(
                    "INSERT INTO transacoes (usuario_id, conta_id, importacao_id, formato, data,"
                    " descricao, descricao_hash, descricao_regra, valor_centavos, fitid,"
                    " hash_unico, estado, possivel_duplicata, criada_em)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                    " ON CONFLICT (hash_unico) DO NOTHING RETURNING id",
                    (
                        self._u,
                        nova.conta_id,
                        nova.importacao_id,
                        _exigir_formato(nova.formato),
                        _exigir_data(nova.data),
                        nova.descricao,
                        nova.descricao_hash,
                        nova.descricao_regra,
                        _exigir_centavos(nova.valor_centavos),
                        nova.fitid,
                        nova.hash_unico,
                        Estado.SEM_CATEGORIA.value,
                        int(nova.possivel_duplicata),
                        self._s.agora_texto(),
                    ),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _traduzir(erro, fk=NaoEncontrado("conta ou importacao inexistente")) from None
            if linha is not None:
                return linha[0], True
            existente = conn.execute(
                "SELECT id FROM transacoes WHERE usuario_id = ? AND hash_unico = ?",
                (self._u, nova.hash_unico),
            ).fetchone()
            if existente is None:  # hash de outro usuario: impossivel (a formula tem conta_id)
                raise ViolacaoIntegridade("violacao de integridade do banco")
            return existente[0], False

    def existe_em_outro_formato(
        self, conta_id: int, data: date, valor_centavos: int, formato: str
    ) -> bool:
        linha = self._s.conn.execute(
            "SELECT 1 FROM transacoes WHERE usuario_id = ? AND conta_id = ? AND data = ?"
            " AND valor_centavos = ? AND formato <> ? LIMIT 1",
            (self._u, conta_id, _exigir_data(data), _exigir_centavos(valor_centavos), formato),
        ).fetchone()
        return linha is not None

    def obter(self, transacao_id: int) -> TransacaoRegistro | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes WHERE id = ? AND usuario_id = ?",
            (transacao_id, self._u),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def por_ids(self, ids: Iterable[int]) -> list[TransacaoRegistro]:
        lista = list(dict.fromkeys(ids))
        resultado: list[TransacaoRegistro] = []
        for inicio in range(0, len(lista), _LOTE_IN):
            parte = lista[inicio : inicio + _LOTE_IN]
            linhas = self._s.conn.execute(
                f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes"
                f" WHERE usuario_id = ? AND id IN ({_marcadores(len(parte))})",
                (self._u, *parte),
            )
            resultado.extend(self._montar(r) for r in linhas)
        resultado.sort(key=lambda t: t.id)
        return resultado

    def listar(self, filtros: FiltroTransacoes) -> tuple[list[TransacaoRegistro], int]:
        condicoes: list[str] = []
        params: list[object] = []
        if filtros.mes is not None:
            inicio, fim = _limites_mes(filtros.mes)
            condicoes.append("data >= ? AND data < ?")
            params += [inicio, fim]
        if filtros.de is not None:
            condicoes.append("data >= ?")
            params.append(filtros.de.isoformat())
        if filtros.ate is not None:
            condicoes.append("data <= ?")
            params.append(filtros.ate.isoformat())
        if filtros.conta_id is not None:
            condicoes.append("conta_id = ?")
            params.append(filtros.conta_id)
        if filtros.categoria_id is not None:
            condicoes.append("categoria_id = ?")
            params.append(filtros.categoria_id)
        if filtros.estado is not None:
            condicoes.append("estado = ?")
            params.append(Estado(filtros.estado).value)
        if filtros.sinal is not None:
            condicoes.append(
                "valor_centavos < 0"
                if Sinal(filtros.sinal) is Sinal.DEBITO
                else "valor_centavos >= 0"
            )
        if filtros.possivel_duplicata is not None:
            condicoes.append(
                "possivel_duplicata = 1" if filtros.possivel_duplicata else "possivel_duplicata = 0"
            )
        termo = normalizar_para_hash_v1(filtros.busca or "")
        if termo:
            condicoes.append("norm_v1(descricao) LIKE ? ESCAPE '\\'")
            params.append(f"%{_escapar_like(termo)}%")
        onde = "".join(f" AND {c}" for c in condicoes)

        (total,) = self._s.conn.execute(
            f"SELECT count(*) FROM transacoes WHERE usuario_id = ?{onde}", (self._u, *params)
        ).fetchone()
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes WHERE usuario_id = ?{onde}"
            " ORDER BY data DESC, id DESC LIMIT ? OFFSET ?",
            (
                self._u,
                *params,
                filtros.por_pagina,
                (filtros.pagina - 1) * filtros.por_pagina,
            ),
        )
        return [self._montar(r) for r in linhas], total

    def transacoes_do_mes(self, mes: str) -> list[Transacao]:
        FiltroTransacoes(mes=mes)  # valida o formato
        inicio, fim = _limites_mes(mes)
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes"
            " WHERE usuario_id = ? AND data >= ? AND data < ? ORDER BY data, id",
            (self._u, inicio, fim),
        )
        return [self._montar(r).para_dominio() for r in linhas]

    def agregados_por_mes(self) -> list[AgregadosDoMes]:
        # Agregacao no SQLite (uma varredura, sem montar linhas): custo ~constante por mes.
        linhas = self._s.conn.execute(
            "SELECT substr(data, 1, 7) AS mes, categoria_id, valor_centavos < 0 AS debito,"
            " sum(valor_centavos), count(*), min(data), max(data)"
            " FROM transacoes WHERE usuario_id = ? GROUP BY mes, categoria_id, debito"
            " ORDER BY mes DESC, categoria_id IS NOT NULL, categoria_id, debito",
            (self._u,),
        ).fetchall()
        meses: list[AgregadosDoMes] = []
        for mes, grupo in groupby(linhas, key=lambda linha: linha[0]):
            itens = list(grupo)
            meses.append(
                AgregadosDoMes(
                    mes=mes,
                    quantidade=sum(linha[4] for linha in itens),
                    primeira_data=date.fromisoformat(min(linha[5] for linha in itens)),
                    ultima_data=date.fromisoformat(max(linha[6] for linha in itens)),
                    agregados=tuple(
                        AgregadoMes(
                            categoria_id=categoria_id,
                            sinal=Sinal.DEBITO if debito else Sinal.CREDITO,
                            soma_centavos=soma,
                            quantidade=quantidade,
                        )
                        for _, categoria_id, debito, soma, quantidade, _, _ in itens
                    ),
                )
            )
        return meses

    def agregados_no_intervalo_por_mes(self, de: date, ate: date) -> list[DadosMes]:
        # Le da pre-agregacao diaria (`resumo_diario`, migracao 0004), nao de `transacoes`.
        linhas = self._s.conn.execute(
            "SELECT substr(data, 1, 7) AS mes, categoria_id, debito, sum(soma_centavos),"
            " sum(quantidade), min(data), max(data)"
            " FROM resumo_diario WHERE usuario_id = ? AND data >= ? AND data <= ?"
            " GROUP BY mes, categoria_id, debito ORDER BY mes, categoria_id, debito",
            (self._u, _exigir_data(de), _exigir_data(ate)),
        ).fetchall()
        meses: list[DadosMes] = []
        for mes, grupo in groupby(linhas, key=lambda linha: linha[0]):
            itens = list(grupo)
            meses.append(
                DadosMes(
                    mes=mes,
                    quantidade=sum(linha[4] for linha in itens),
                    primeira_data=date.fromisoformat(min(linha[5] for linha in itens)),
                    ultima_data=date.fromisoformat(max(linha[6] for linha in itens)),
                    agregados=tuple(
                        AgregadoMes(
                            categoria_id=categoria_id or None,
                            sinal=Sinal.DEBITO if debito else Sinal.CREDITO,
                            soma_centavos=soma,
                            quantidade=quantidade,
                        )
                        for _, categoria_id, debito, soma, quantidade, _, _ in itens
                    ),
                )
            )
        return meses

    def agregados_no_intervalo(self, de: date, ate: date) -> list[AgregadoMes]:
        linhas = self._s.conn.execute(
            "SELECT categoria_id, debito, sum(soma_centavos), sum(quantidade)"
            " FROM resumo_diario WHERE usuario_id = ? AND data >= ? AND data <= ?"
            " GROUP BY categoria_id, debito ORDER BY categoria_id, debito",
            (self._u, _exigir_data(de), _exigir_data(ate)),
        )
        return [
            AgregadoMes(
                categoria_id=categoria_id or None,
                sinal=Sinal.DEBITO if debito else Sinal.CREDITO,
                soma_centavos=soma,
                quantidade=quantidade,
            )
            for categoria_id, debito, soma, quantidade in linhas
        ]

    def resumo_diario_consistente(self) -> bool:
        """Checagem barata: contagem e soma de `transacoes` == as de `resumo_diario`.

        Manutencao do banco inteiro (todos os usuarios): a tabela e derivada, sem dado
        exposto, e `abrir_banco` a confere/reconstroi na subida."""
        real = self._s.conn.execute(
            "SELECT count(*), ifnull(sum(valor_centavos), 0) FROM transacoes"
        ).fetchone()
        resumo = self._s.conn.execute(
            "SELECT ifnull(sum(quantidade), 0), ifnull(sum(soma_centavos), 0) FROM resumo_diario"
        ).fetchone()
        return tuple(real) == tuple(resumo)

    def reconstruir_resumo_diario(self) -> None:
        with self._s.transacao():
            # Banco inteiro (ver `resumo_diario_consistente`).
            self._s.conn.execute("DELETE FROM resumo_diario")
            self._s.conn.execute(
                "INSERT INTO resumo_diario (usuario_id, data, categoria_id, debito, soma_centavos,"
                " quantidade) SELECT usuario_id, data, ifnull(categoria_id, 0),"
                " valor_centavos < 0, sum(valor_centavos), count(*) FROM transacoes"
                " GROUP BY usuario_id, data, ifnull(categoria_id, 0), valor_centavos < 0"
            )

    def maiores_saidas(self, de: date, ate: date, limite: int) -> list[Transacao]:
        """Depende do indice parcial `idx_transacoes_saida_valor` (migracao 0004): a consulta
        usa `INDEXED BY` e falha se ele nao existir."""
        # `INDEXED BY` (migracao 0004): percorre as saidas por valor e para no `limite`.
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes INDEXED BY idx_transacoes_saida_valor"
            f" WHERE usuario_id = ? AND valor_centavos < 0 AND data >= ? AND data <= ?"
            f" AND {_GASTO} ORDER BY valor_centavos, data DESC, id DESC LIMIT ?",
            (self._u, _exigir_data(de), _exigir_data(ate), limite),
        )
        return [self._montar(r).para_dominio() for r in linhas]

    def saidas_recorrentes_candidatas(self, de: date, ate: date) -> list[Transacao]:
        # Pre-filtro barato (superconjunto): descricoes com >= 3 debitos na janela; o dominio
        # confere os meses distintos, a faixa de +-10% e a categoria de gasto.
        janela = (self._u, _exigir_data(de), _exigir_data(ate))
        hashes = [
            r[0]
            for r in self._s.conn.execute(
                "SELECT descricao_hash FROM transacoes"
                " WHERE usuario_id = ? AND data >= ? AND data <= ? AND valor_centavos < 0"
                " GROUP BY descricao_hash HAVING count(*) >= 3",
                janela,
            )
        ]
        candidatas: list[Transacao] = []
        for i in range(0, len(hashes), _LOTE_IN):
            lote = hashes[i : i + _LOTE_IN]
            linhas = self._s.conn.execute(
                f"SELECT {_COLUNAS_TRANSACAO} FROM transacoes"
                " WHERE usuario_id = ? AND data >= ? AND data <= ? AND valor_centavos < 0"
                f" AND descricao_hash IN ({_marcadores(len(lote))})",
                (*janela, *lote),
            )
            candidatas += [self._montar(r).para_dominio() for r in linhas]
        candidatas.sort(key=lambda t: (t.data, t.id or 0))
        return candidatas

    def ids_por_estado(self, estados: Sequence[Estado]) -> list[int]:
        valores = [Estado(e).value for e in estados]
        if not valores:
            return []
        linhas = self._s.conn.execute(
            "SELECT id FROM transacoes"
            f" WHERE usuario_id = ? AND estado IN ({_marcadores(len(valores))}) ORDER BY id",
            (self._u, *valores),
        )
        return [r[0] for r in linhas]

    def ids_para_regra(self, padrao: str, sinal: Sinal) -> list[int]:
        condicao_sinal = (
            "valor_centavos < 0" if Sinal(sinal) is Sinal.DEBITO else "valor_centavos >= 0"
        )
        linhas = self._s.conn.execute(
            f"SELECT id FROM transacoes WHERE usuario_id = ? AND {condicao_sinal}"
            " AND instr(descricao_regra, ?) > 0"
            " AND (origem_categoria IS NULL OR origem_categoria <> 'usuario') ORDER BY id",
            (self._u, padrao),
        )
        return [r[0] for r in linhas]

    def _atualizar(
        self,
        condicao: str,
        transacao_id: int,
        categoria_id: int | None,
        origem: Origem | None,
        estado: Estado,
        confianca: float | None,
        sugestao_categoria_id: int | None,
    ) -> bool:
        if confianca is not None and not 0 <= confianca <= 1:
            raise ValueError("confianca deve estar entre 0 e 1")
        try:
            cursor = self._s.conn.execute(
                "UPDATE transacoes SET categoria_id = ?, origem_categoria = ?, estado = ?,"
                " confianca = ?, sugestao_categoria_id = ?"
                f" WHERE id = ? AND usuario_id = ?{condicao}",
                (
                    categoria_id,
                    Origem(origem).value if origem is not None else None,
                    Estado(estado).value,
                    confianca,
                    sugestao_categoria_id,
                    transacao_id,
                    self._u,
                ),
            )
        except sqlite3.IntegrityError as erro:
            # FK composta / gatilho da sugestao: categoria de outro usuario = inexistente.
            if getattr(erro, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_TRIGGER":
                raise NaoEncontrado("categoria inexistente") from None
            raise _traduzir(erro, fk=NaoEncontrado("categoria inexistente")) from None
        return cursor.rowcount == 1

    def atualizar_categoria_condicional(
        self,
        transacao_id: int,
        categoria_id: int | None,
        origem: Origem | None,
        estado: Estado,
        confianca: float | None = None,
        sugestao_categoria_id: int | None = None,
    ) -> bool:
        return self._atualizar(
            " AND origem_categoria IS NULL",
            transacao_id,
            categoria_id,
            origem,
            estado,
            confianca,
            sugestao_categoria_id,
        )

    def atualizar_categoria_se_nao_usuario(
        self, transacao_id: int, categoria_id: int, origem: Origem, estado: Estado
    ) -> bool:
        return self._atualizar(
            " AND (origem_categoria IS NULL OR origem_categoria <> 'usuario')",
            transacao_id,
            categoria_id,
            origem,
            estado,
            None,
            None,
        )

    def atualizar_categoria(
        self, transacao_id: int, categoria_id: int, origem: Origem, estado: Estado
    ) -> bool:
        return self._atualizar("", transacao_id, categoria_id, origem, estado, None, None)


# ---------------------------------------------------------------------- categorias

_COLUNAS_CATEGORIA = "id, nome, tipo, padrao, ativa, protegida, investimento"


class CategoriasSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @staticmethod
    def _montar(linha: sqlite3.Row) -> Categoria:
        return Categoria(
            id=linha["id"],
            nome=linha["nome"],
            tipo=TipoCategoria(linha["tipo"]),
            padrao=bool(linha["padrao"]),
            ativa=bool(linha["ativa"]),
            protegida=bool(linha["protegida"]),
            investimento=bool(linha["investimento"]),
        )

    @staticmethod
    def _limpar_nome(nome: str) -> tuple[str, str]:
        limpo = " ".join((nome or "").split())
        if not limpo or len(limpo) > TAMANHO_MAXIMO_NOME_CATEGORIA:
            raise CategoriaInvalida(
                f"nome deve ter entre 1 e {TAMANHO_MAXIMO_NOME_CATEGORIA} caracteres"
            )
        return limpo, normalizar_para_hash_v1(limpo)

    def _exigir(self, categoria_id: int) -> Categoria:
        categoria = self.obter(categoria_id)
        if categoria is None:
            raise NaoEncontrado("categoria inexistente")
        return categoria

    def semear_padrao(self) -> int:
        """Cria as categorias padrao do usuario do escopo, uma unica vez por usuario.

        O marcador e `categorias_padrao_v1:<usuario_id>` (a 0007 converteu o marcador
        global antigo no do usuario 1). Chamar na criacao de cada usuario."""
        conn = self._s.conn
        marcador = f"{SEED_CATEGORIAS}:{self._u}"
        with self._s.transacao():
            if conn.execute("SELECT 1 FROM seed_aplicado WHERE nome = ?", (marcador,)).fetchone():
                return 0
            criadas = 0
            for semente in CATEGORIAS_PADRAO:
                criadas += conn.execute(
                    "INSERT INTO categorias (usuario_id, nome, nome_normalizado, tipo, padrao,"
                    " ativa, protegida, investimento) VALUES (?, ?, ?, ?, 1, 1, ?, ?)"
                    " ON CONFLICT (usuario_id, nome_normalizado) DO NOTHING",
                    (
                        self._u,
                        semente.nome,
                        normalizar_para_hash_v1(semente.nome),
                        semente.tipo.value,
                        int(semente.protegida),
                        int(semente.investimento),
                    ),
                ).rowcount
            conn.execute(
                "INSERT INTO seed_aplicado (nome, aplicado_em) VALUES (?, ?)",
                (marcador, self._s.agora_texto()),
            )
        return criadas

    def obter(self, categoria_id: int) -> Categoria | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_CATEGORIA} FROM categorias WHERE id = ? AND usuario_id = ?",
            (categoria_id, self._u),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def obter_por_nome(self, nome: str) -> Categoria | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_CATEGORIA} FROM categorias"
            " WHERE usuario_id = ? AND nome_normalizado = ?",
            (self._u, normalizar_para_hash_v1(" ".join((nome or "").split()))),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def listar(self, incluir_inativas: bool = False) -> list[Categoria]:
        filtro = "" if incluir_inativas else " AND ativa = 1"
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_CATEGORIA} FROM categorias WHERE usuario_id = ?{filtro} ORDER BY id",
            (self._u,),
        )
        return [self._montar(r) for r in linhas]

    def criar(self, nome: str, tipo: TipoCategoria) -> Categoria:
        limpo, normalizado = self._limpar_nome(nome)
        try:
            tipo_valido = TipoCategoria(tipo)
        except ValueError:
            raise CategoriaInvalida("tipo deve ser saida, entrada ou neutra") from None
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO categorias (usuario_id, nome, nome_normalizado, tipo, padrao,"
                    " ativa, protegida) VALUES (?, ?, ?, ?, 0, 1, 0)"
                    f" RETURNING {_COLUNAS_CATEGORIA}",
                    (self._u, limpo, normalizado, tipo_valido.value),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _traduzir(erro, unico=NomeDuplicado(_NOME_USADO)) from None
        return self._montar(linha)

    def renomear(self, categoria_id: int, nome: str) -> Categoria:
        limpo, normalizado = self._limpar_nome(nome)
        with self._s.transacao():
            self._exigir(categoria_id)
            try:
                self._s.conn.execute(
                    "UPDATE categorias SET nome = ?, nome_normalizado = ?"
                    " WHERE id = ? AND usuario_id = ?",
                    (limpo, normalizado, categoria_id, self._u),
                )
            except sqlite3.IntegrityError as erro:
                raise _traduzir(erro, unico=NomeDuplicado(_NOME_USADO)) from None
            return self._exigir(categoria_id)

    def ativar(self, categoria_id: int) -> Categoria:
        with self._s.transacao():
            self._exigir(categoria_id)
            self._s.conn.execute(
                "UPDATE categorias SET ativa = 1 WHERE id = ? AND usuario_id = ?",
                (categoria_id, self._u),
            )
            return self._exigir(categoria_id)

    def desativar(self, categoria_id: int) -> Categoria:
        with self._s.transacao():
            if self._exigir(categoria_id).protegida:
                raise CategoriaProtegida("categoria protegida nao pode ser desativada")
            self._s.conn.execute(
                "UPDATE categorias SET ativa = 0 WHERE id = ? AND usuario_id = ?",
                (categoria_id, self._u),
            )
            return self._exigir(categoria_id)

    def definir_investimento(self, categoria_id: int, investimento: bool) -> Categoria:
        with self._s.transacao():
            if investimento and self._exigir(categoria_id).tipo is not TipoCategoria.NEUTRA:
                raise CategoriaInvalida("so categoria neutra pode contar como investimento")
            self._s.conn.execute(
                "UPDATE categorias SET investimento = ? WHERE id = ? AND usuario_id = ?",
                (int(investimento), categoria_id, self._u),
            )
            return self._exigir(categoria_id)

    def contar_em_uso(self, categoria_id: int) -> int:
        (n,) = self._s.conn.execute(
            "SELECT count(*) FROM transacoes WHERE usuario_id = ? AND categoria_id = ?",
            (self._u, categoria_id),
        ).fetchone()
        return n

    def excluir(self, categoria_id: int, mover_para: int | None = None) -> None:
        conn = self._s.conn
        with self._s.transacao():
            if self._exigir(categoria_id).protegida:
                raise CategoriaProtegida("categoria protegida nao pode ser excluida")
            em_uso = self.contar_em_uso(categoria_id)
            if mover_para is not None:
                if mover_para == categoria_id:
                    raise CategoriaInvalida("mover_para deve ser outra categoria")
                destino = self.obter(mover_para)
                if destino is None or not destino.ativa:
                    raise CategoriaInvalida("mover_para deve ser uma categoria ativa existente")
                conn.execute(
                    "UPDATE transacoes SET categoria_id = ?"
                    " WHERE usuario_id = ? AND categoria_id = ?",
                    (mover_para, self._u, categoria_id),
                )
                conn.execute(
                    "UPDATE regras SET categoria_id = ?, atualizada_em = ?"
                    " WHERE usuario_id = ? AND categoria_id = ?",
                    (mover_para, self._s.agora_texto(), self._u, categoria_id),
                )
            elif em_uso:
                raise CategoriaEmUso(em_uso)
            conn.execute(
                "DELETE FROM categorias WHERE id = ? AND usuario_id = ?", (categoria_id, self._u)
            )


# -------------------------------------------------------------------------- regras

_COLUNAS_REGRA = "id, padrao, sinal, categoria_id, ativa"


class RegrasSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @staticmethod
    def _montar(linha: sqlite3.Row) -> Regra:
        return Regra(
            id=linha["id"],
            padrao=linha["padrao"],
            sinal=Sinal(linha["sinal"]),
            categoria_id=linha["categoria_id"],
            ativa=bool(linha["ativa"]),
        )

    def _validar(self, padrao: str, sinal: Sinal, categoria_id: int) -> tuple[str, str]:
        if not isinstance(padrao, str) or not padrao.strip():
            raise ValueError("padrao vazio")
        if not self._s.conn.execute(
            "SELECT 1 FROM categorias WHERE id = ? AND usuario_id = ?", (categoria_id, self._u)
        ).fetchone():
            raise NaoEncontrado("categoria inexistente")
        return padrao.strip(), Sinal(sinal).value

    def criar(self, padrao: str, sinal: Sinal, categoria_id: int) -> Regra:
        with self._s.transacao():
            p, s = self._validar(padrao, sinal, categoria_id)
            agora = self._s.agora_texto()
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO regras (usuario_id, padrao, sinal, categoria_id, ativa, criada_em,"
                    f" atualizada_em) VALUES (?, ?, ?, ?, 1, ?, ?) RETURNING {_COLUNAS_REGRA}",
                    (self._u, p, s, categoria_id, agora, agora),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _traduzir(
                    erro, unico=RegraDuplicada("ja existe regra com esse padrao e sinal")
                ) from None
        return self._montar(linha)

    def criar_ou_atualizar(self, padrao: str, sinal: Sinal, categoria_id: int) -> Regra:
        with self._s.transacao():
            p, s = self._validar(padrao, sinal, categoria_id)
            agora = self._s.agora_texto()
            linha = self._s.conn.execute(
                "INSERT INTO regras (usuario_id, padrao, sinal, categoria_id, ativa, criada_em,"
                " atualizada_em) VALUES (?, ?, ?, ?, 1, ?, ?)"
                " ON CONFLICT (usuario_id, padrao, sinal) DO UPDATE SET"
                " categoria_id = excluded.categoria_id, ativa = 1,"
                f" atualizada_em = excluded.atualizada_em RETURNING {_COLUNAS_REGRA}",
                (self._u, p, s, categoria_id, agora, agora),
            ).fetchone()
        return self._montar(linha)

    def obter(self, regra_id: int) -> Regra | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_REGRA} FROM regras WHERE id = ? AND usuario_id = ?",
            (regra_id, self._u),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def listar(self, apenas_ativas: bool = False) -> list[Regra]:
        if apenas_ativas:
            sql = (
                "SELECT r.id, r.padrao, r.sinal, r.categoria_id, r.ativa FROM regras r"
                " JOIN categorias c ON c.id = r.categoria_id"
                " WHERE r.usuario_id = ? AND r.ativa = 1 AND c.ativa = 1 ORDER BY r.id"
            )
        else:
            sql = f"SELECT {_COLUNAS_REGRA} FROM regras WHERE usuario_id = ? ORDER BY id"
        return [self._montar(r) for r in self._s.conn.execute(sql, (self._u,))]

    def definir_ativa(self, regra_id: int, ativa: bool) -> Regra:
        linha = self._s.conn.execute(
            "UPDATE regras SET ativa = ?, atualizada_em = ? WHERE id = ? AND usuario_id = ?"
            f" RETURNING {_COLUNAS_REGRA}",
            (int(bool(ativa)), self._s.agora_texto(), regra_id, self._u),
        ).fetchone()
        if linha is None:
            raise NaoEncontrado("regra inexistente")
        return self._montar(linha)

    def excluir(self, regra_id: int) -> None:
        apagadas = self._s.conn.execute(
            "DELETE FROM regras WHERE id = ? AND usuario_id = ?", (regra_id, self._u)
        ).rowcount
        if apagadas == 0:
            raise NaoEncontrado("regra inexistente")


# -------------------------------------------------------------------------- saldos


class SaldosSqlite:
    """`saldos_informados` nao tem `usuario_id`: o escopo vem de `contas`/`importacoes`."""

    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @staticmethod
    def _montar(linha: sqlite3.Row) -> SaldoInformado:
        return SaldoInformado(
            id=linha["id"],
            conta_id=linha["conta_id"],
            importacao_id=linha["importacao_id"],
            data=date.fromisoformat(linha["data"]),
            valor_centavos=linha["valor_centavos"],
        )

    def inserir_saldo(
        self, conta_id: int, importacao_id: int, data: date, valor_centavos: int
    ) -> SaldoInformado:
        # So grava se a conta e a importacao forem do usuario (sem linha -> inexistente).
        try:
            linha = self._s.conn.execute(
                "INSERT INTO saldos_informados (conta_id, importacao_id, data, valor_centavos)"
                " SELECT c.id, i.id, ?, ? FROM contas c"
                " JOIN importacoes i ON i.usuario_id = c.usuario_id"
                " WHERE c.usuario_id = ? AND c.id = ? AND i.id = ?"
                " RETURNING id, conta_id, importacao_id, data, valor_centavos",
                (
                    _exigir_data(data),
                    _exigir_centavos(valor_centavos),
                    self._u,
                    conta_id,
                    importacao_id,
                ),
            ).fetchone()
        except sqlite3.IntegrityError as erro:
            raise _traduzir(erro, fk=NaoEncontrado("conta ou importacao inexistente")) from None
        if linha is None:
            raise NaoEncontrado("conta ou importacao inexistente")
        return self._montar(linha)

    def ultimo_saldo_ate(self, conta_id: int, data: date) -> SaldoInformado | None:
        linha = self._s.conn.execute(
            "SELECT s.id, s.conta_id, s.importacao_id, s.data, s.valor_centavos"
            " FROM saldos_informados s JOIN contas c ON c.id = s.conta_id"
            " WHERE c.usuario_id = ? AND s.conta_id = ? AND s.data <= ?"
            " ORDER BY s.data DESC, s.id DESC LIMIT 1",
            (self._u, conta_id, _exigir_data(data)),
        ).fetchone()
        return self._montar(linha) if linha is not None else None


# ------------------------------------------------------------------------ orcamentos


class OrcamentosSqlite:
    """`orcamentos` nao tem `usuario_id`: o escopo vem da categoria (que e do usuario)."""

    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    def listar(self) -> list[Orcamento]:
        linhas = self._s.conn.execute(
            "SELECT o.categoria_id, o.limite_centavos FROM orcamentos o"
            " JOIN categorias c ON c.id = o.categoria_id"
            " WHERE c.usuario_id = ? ORDER BY o.categoria_id",
            (self._u,),
        )
        return [Orcamento(r["categoria_id"], r["limite_centavos"]) for r in linhas]

    def definir(self, categoria_id: int, limite_centavos: int) -> Orcamento:
        limite = _exigir_centavos(limite_centavos)
        with self._s.transacao():
            tipo = self._s.conn.execute(
                "SELECT tipo FROM categorias WHERE id = ? AND usuario_id = ?",
                (categoria_id, self._u),
            ).fetchone()
            if tipo is None:
                raise NaoEncontrado("categoria inexistente")
            if tipo["tipo"] != TipoCategoria.SAIDA.value:
                raise OrcamentoInvalido("so categoria de saida pode ter meta")
            try:
                self._s.conn.execute(
                    "INSERT INTO orcamentos (categoria_id, limite_centavos, criado_em)"
                    " SELECT id, ?, ? FROM categorias WHERE id = ? AND usuario_id = ?"
                    " ON CONFLICT (categoria_id) DO UPDATE SET"
                    " limite_centavos = excluded.limite_centavos",
                    (limite, self._s.agora_texto(), categoria_id, self._u),
                )
            except sqlite3.IntegrityError as erro:
                raise _traduzir(erro, fk=NaoEncontrado("categoria inexistente")) from None
        return Orcamento(categoria_id, limite)

    def remover(self, categoria_id: int) -> None:
        with self._s.transacao():
            apagadas = self._s.conn.execute(
                "DELETE FROM orcamentos WHERE categoria_id = ?"
                " AND categoria_id IN (SELECT id FROM categorias WHERE usuario_id = ?)",
                (categoria_id, self._u),
            ).rowcount
            if not apagadas:
                raise NaoEncontrado("meta inexistente")


# --------------------------------------------------------------------------- banco


class BancoSqlite:
    """Unidade de trabalho sobre UMA conexao SQLite (uma por thread/processo), com o escopo
    de UM usuario (`usuario_id`): os repositorios so enxergam e gravam registros dele."""

    def __init__(
        self,
        conn: sqlite3.Connection,
        segredo: bytes,
        usuario_id: int,
        relogio: Relogio = agora_utc,
        *,
        sessao: Sessao | None = None,
    ) -> None:
        u = _exigir_usuario(usuario_id)
        self.usuario_id = u
        self._segredo = segredo
        self._sessao = sessao if sessao is not None else Sessao(conn, relogio)
        self.contas = ContasSqlite(self._sessao, segredo, u)
        self.importacoes = ImportacoesSqlite(self._sessao, u)
        self.transacoes = TransacoesSqlite(self._sessao, u)
        self.categorias = CategoriasSqlite(self._sessao, u)
        self.orcamentos = OrcamentosSqlite(self._sessao, u)
        self.regras = RegrasSqlite(self._sessao, u)
        self.saldos = SaldosSqlite(self._sessao, u)
        self.fila = FilaSqlite(self._sessao, u)
        self.mercado = MercadoSqlite(self._sessao, u)

    def com_usuario(self, usuario_id: int) -> "BancoSqlite":
        """Mesma conexao e MESMA sessao (transacoes aninham), com o escopo de outro usuario.

        Usado pelo worker: a tarefa de classificacao e processada como do dono dela."""
        return BancoSqlite(self._sessao.conn, self._segredo, usuario_id, sessao=self._sessao)

    @property
    def conexao(self) -> sqlite3.Connection:
        return self._sessao.conn

    @property
    def sessao(self) -> Sessao:
        """Sessao compartilhada (ex.: `AcessoSqlite(sessao=banco.sessao)` na mesma transacao)."""
        return self._sessao

    def transacao(self) -> AbstractContextManager[None]:
        return self._sessao.transacao()

    def fechar(self) -> None:
        self._sessao.conn.close()

    def __enter__(self) -> "BancoSqlite":
        return self

    def __exit__(self, *_: object) -> None:
        self.fechar()


def abrir_banco(
    caminho: Path | str,
    *,
    segredo: str | None = None,
    relogio: Relogio = agora_utc,
    semear: bool = True,
    usuario_id: int,
) -> BancoSqlite:
    """Conecta, aplica migracoes pendentes, carrega o segredo e (por padrao) semeia as
    categorias do usuario do escopo. `usuario_id` e obrigatorio: nao ha escopo implicito."""
    conn = conectar(caminho)
    try:
        aplicar_migracoes(conn, relogio)
        banco = BancoSqlite(conn, carregar_segredo(caminho, segredo), usuario_id, relogio)
        if semear:
            banco.categorias.semear_padrao()
        if not banco.transacoes.resumo_diario_consistente():
            LOG.warning("resumo_diario inconsistente; reconstruindo a partir de transacoes")
            banco.transacoes.reconstruir_resumo_diario()
    except BaseException:
        conn.close()
        raise
    return banco


def abrir_banco_da_config(config: Config, relogio: Relogio = agora_utc) -> BancoSqlite:
    """Abre o banco da config com o escopo do dono inicial (usuario 1 da 0007): usado na
    subida da API e do worker para migrar e semear. Requisicoes usam o usuario da sessao."""
    return abrir_banco(
        config.db_path, segredo=config.segredo, relogio=relogio, usuario_id=USUARIO_INICIAL
    )
