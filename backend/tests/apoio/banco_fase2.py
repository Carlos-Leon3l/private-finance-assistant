"""Banco "da Fase 2" (schema na versao 6) gerado por codigo, so com dados ficticios.

Abre um banco novo, aplica as migracoes ate a 0006 e popula TODAS as tabelas com SQL do
schema daquela versao (o codigo atual dos repositorios ja e o da 0007). As transacoes vem
do gerador de exemplos (`scripts/gerar_exemplos.py`). Nunca copia um banco real.
"""

import importlib.util
from pathlib import Path

from assistente.adaptadores.sqlite.conexao import aplicar_migracoes, conectar
from assistente.dominio.categoria import CATEGORIAS_PADRAO
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra

__all__ = ["TABELAS_COM_DONO", "TABELAS_FASE2", "contagens", "criar_banco_fase2"]

_SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "gerar_exemplos.py"
_INSTANTE = "2026-11-01T12:00:00.000000Z"

# Tabelas que recebem `usuario_id = 1` na 0007.
TABELAS_COM_DONO = ("contas", "importacoes", "categorias", "transacoes", "regras")
TABELAS_FASE2 = (
    "seed_aplicado",
    *TABELAS_COM_DONO,
    "importacao_transacoes",
    "saldos_informados",
    "orcamentos",
    "resumo_diario",
    "tarefas",
    "tarefa_itens",
    "ativos_acompanhados",
    "fontes_noticias",
    "cotacoes",
    "noticias",
    "coletas",
    "briefings",
)


def _exemplos():
    spec = importlib.util.spec_from_file_location("gerar_exemplos_fase2", _SCRIPT)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def contagens(conn) -> dict[str, int]:
    return {t: conn.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in TABELAS_FASE2}


def criar_banco_fase2(caminho: Path) -> dict[str, int]:
    """Cria o banco em `caminho` (versao 6) e devolve um resumo com ids uteis."""
    exemplos = _exemplos()
    conn = conectar(caminho)
    try:
        assert aplicar_migracoes(conn, ate=6) == [1, 2, 3, 4, 5, 6]
        x = conn.execute
        x("BEGIN IMMEDIATE")
        # Seed de categorias como a Fase 2 fazia (marcador global).
        for semente in CATEGORIAS_PADRAO:
            x(
                "INSERT INTO categorias (nome, nome_normalizado, tipo, padrao, ativa, protegida,"
                " investimento) VALUES (?, ?, ?, 1, 1, ?, ?)",
                (
                    semente.nome,
                    normalizar_para_hash_v1(semente.nome),
                    semente.tipo.value,
                    int(semente.protegida),
                    int(semente.investimento),
                ),
            )
        x("INSERT INTO seed_aplicado VALUES ('categorias_padrao_v1', ?)", (_INSTANTE,))
        x(
            "INSERT INTO categorias (nome, nome_normalizado, tipo, ativa)"
            " VALUES ('Pets Ficticios', 'pets ficticios', 'saida', 0)"
        )
        categoria = {r[0]: r[1] for r in x("SELECT nome, id FROM categorias").fetchall()}

        x(
            "INSERT INTO contas (chave, banco, numero_mascarado, apelido, criada_em)"
            " VALUES ('chave-ficticia-1', 'Banco Exemplo', '0456', 'Conta Exemplo', ?)",
            (_INSTANTE,),
        )
        x(
            "INSERT INTO contas (chave, banco, numero_mascarado, apelido, criada_em)"
            " VALUES ('chave-ficticia-2', '', NULL, 'Carteira', ?)",
            (_INSTANTE,),
        )
        for i in (1, 2):
            x(
                "INSERT INTO importacoes (conta_id, formato, hash_arquivo, total, novas,"
                " criada_em) VALUES (1, ?, ?, 0, 0, ?)",
                ("ofx" if i == 1 else "csv", f"{i:064x}", _INSTANTE),
            )

        ids: list[int] = []
        for n, (dia, descricao, valor, nome_categoria) in enumerate(exemplos.TRANSACOES):
            importacao = 1 if n % 3 else 2
            if n % 5 == 0:  # sem categoria (vai para a fila)
                cat, origem, estado, sugestao, confianca = None, None, "sem_categoria", None, None
            elif n % 7 == 0:  # revisao com sugestao da IA
                cat, origem, estado = None, None, "pendente_revisao"
                sugestao, confianca = categoria[nome_categoria], 0.4
            else:
                cat, origem, estado = (
                    categoria[nome_categoria],
                    ("regra", "ia", "usuario")[n % 3],
                    "classificada",
                )
                sugestao, confianca = None, (0.9 if n % 3 == 1 else None)
            (tid,) = x(
                "INSERT INTO transacoes (conta_id, importacao_id, formato, data, descricao,"
                " descricao_hash, descricao_regra, valor_centavos, fitid, hash_unico,"
                " categoria_id, origem_categoria, estado, confianca, sugestao_categoria_id,"
                " possivel_duplicata, criada_em)"
                " VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                (
                    importacao,
                    "ofx" if importacao == 1 else "csv",
                    dia,
                    descricao,
                    normalizar_para_hash_v1(descricao),
                    normalizar_para_regra(descricao),
                    valor,
                    f"F{n}" if importacao == 1 else None,
                    f"hash-fase2-{n}",
                    cat,
                    origem,
                    estado,
                    confianca,
                    sugestao,
                    int(n == 4),
                    _INSTANTE,
                ),
            ).fetchone()
            ids.append(tid)
            x("INSERT INTO importacao_transacoes VALUES (?, ?)", (importacao, tid))
            if n % 4 == 0 and importacao == 1:  # extrato sobreposto
                x("INSERT INTO importacao_transacoes VALUES (2, ?)", (tid,))

        x(
            "INSERT INTO saldos_informados (conta_id, importacao_id, data, valor_centavos)"
            " VALUES (1, 1, '2026-10-31', 123456), (1, 2, '2026-11-30', 98765)"
        )
        x(
            "INSERT INTO regras (padrao, sinal, categoria_id, ativa, criada_em, atualizada_em)"
            " VALUES ('SUPERMERCADO', 'debito', ?, 1, ?, ?), ('NETFLIX', 'debito', ?, 0, ?, ?)",
            (
                categoria["Mercado"],
                _INSTANTE,
                _INSTANTE,
                categoria["Assinaturas"],
                _INSTANTE,
                _INSTANTE,
            ),
        )
        x(
            "INSERT INTO orcamentos VALUES (?, 80000, ?), (?, 20000, ?)",
            (categoria["Mercado"], _INSTANTE, categoria["Lazer"], _INSTANTE),
        )

        # Tarefa de classificacao pendente (antes da 0007) com os itens `na_fila`.
        na_fila = [t for n, t in enumerate(ids) if n % 5 == 0][:10]
        (tarefa_classificar,) = x(
            "INSERT INTO tarefas (tipo, status, proxima_tentativa_em, criada_em, atualizada_em)"
            " VALUES ('classificar', 'pendente', ?, ?, ?) RETURNING id",
            (_INSTANTE, _INSTANTE, _INSTANTE),
        ).fetchone()
        x(
            "INSERT INTO tarefa_itens VALUES " + ",".join("(?, ?)" for _ in na_fila),
            [v for t in na_fila for v in (tarefa_classificar, t)],
        )
        x(
            "UPDATE transacoes SET estado = 'na_fila'"
            f" WHERE id IN ({','.join('?' * len(na_fila))})",
            na_fila,
        )
        x(
            "INSERT INTO tarefas (tipo, status, proxima_tentativa_em, criada_em, atualizada_em)"
            " VALUES ('coletar_mercado', 'concluida', ?, ?, ?)",
            (_INSTANTE, _INSTANTE, _INSTANTE),
        )

        x(
            "INSERT INTO ativos_acompanhados (codigo, nome, tipo, ordem)"
            " VALUES ('PETR4.SA', 'Petrobras PN', 'acao', 4)"
        )
        x(
            "INSERT INTO fontes_noticias (nome, url) VALUES ('Feed Ficticio',"
            " 'https://exemplo.invalid/feed')"
        )
        x(
            "INSERT INTO noticias (fonte_id, titulo, link, link_normalizado, publicada_em,"
            " coletada_em) VALUES (1, 'Noticia ficticia', 'https://exemplo.invalid/n1',"
            " 'https://exemplo.invalid/n1', ?, ?)",
            (_INSTANTE, _INSTANTE),
        )
        x("INSERT INTO cotacoes VALUES ('yahoo:^BVSP', '2026-11-03', 1300000000)")
        x("INSERT INTO coletas VALUES ('yahoo:^BVSP', ?, ?, NULL)", (_INSTANTE, _INSTANTE))
        x(
            "INSERT INTO briefings (gerado_em, origem, texto, fatos_json)"
            " VALUES (?, 'deterministico', 'Resumo ficticio.', '{}')",
            (_INSTANTE,),
        )
        x("COMMIT")
        return {
            "transacoes": len(ids),
            "tarefa_classificar": tarefa_classificar,
            "itens_na_fila": len(na_fila),
        }
    finally:
        conn.close()
