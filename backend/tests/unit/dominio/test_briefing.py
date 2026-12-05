"""Dominio do briefing (RF-06, RNF-04): fatos, orcamento de tokens e validacao. Sem rede."""

import json
from datetime import date

import pytest

from assistente.dominio.briefing import (
    LIMITE_TOKENS_PROMPT,
    MAX_ATIVOS,
    MAX_MANCHETES,
    TAMANHO_MAXIMO_MANCHETE,
    TOKENS_SAIDA,
    AtivoAtual,
    IndicadorAtual,
    escolher_texto,
    estimar_tokens,
    formatar_percentual,
    formatar_valor,
    interpretar_frases,
    montar_fatos,
    montar_prompt,
    numeros_conferem,
    texto_deterministico,
)
from assistente.dominio.mercado import INDICADORES_BCB, OrigemBriefing, Periodicidade

HOJE = date(2026, 12, 4)

INDICADORES = [
    IndicadorAtual("selic", "Selic meta", Periodicidade.DIARIA, 150000, date(2026, 12, 3)),
    IndicadorAtual("cdi", "CDI", Periodicidade.DIARIA, 149000, date(2026, 12, 3)),
    IndicadorAtual("ipca", "IPCA", Periodicidade.MENSAL, 5600, date(2026, 11, 1), 45000),
]
ATIVOS = [
    AtivoAtual("^BVSP", "Ibovespa", 1_283_456_700, date(2026, 12, 3), 5200, 103000),
    AtivoAtual("USDBRL=X", "Dólar", 54321, date(2026, 12, 3), -1000, None),
]
MANCHETES = ["Copom mantém juros em reunião fictícia", "Bolsa fictícia fecha estável"]


def _fatos():
    return montar_fatos(HOJE, INDICADORES, ATIVOS, MANCHETES)


# ------------------------------------------------------------------ formatacao


@pytest.mark.parametrize(
    ("e4", "esperado"),
    [(1_283_456_700, "128.345,67"), (54321, "5,43"), (0, "0,00"), (-12_345_678, "-1.234,57")],
)
def test_formatar_valor_pt_br(e4, esperado):
    assert formatar_valor(e4) == esperado


def test_formatar_percentual_com_sinal_e_zero_sem_sinal():
    assert formatar_percentual(150000) == "15,00%"
    assert formatar_percentual(5200, sinal=True) == "+0,52%"
    assert formatar_percentual(-1000, sinal=True) == "-0,10%"
    assert formatar_percentual(-40, sinal=True) == "0,00%"  # arredonda a zero: sem sinal
    assert formatar_percentual(12_345_678) == "1.234,57%"


def test_formatar_recusa_float():
    with pytest.raises(TypeError):
        formatar_valor(1.5)  # type: ignore[arg-type]


# ------------------------------------------------------------------ fatos


def test_fatos_formatados_e_serializaveis():
    fatos = _fatos()
    d = fatos.como_dict()
    assert set(d) == {"referencia", "indicadores", "ativos", "manchetes"}
    assert d["referencia"] == "04/12/2026"
    assert d["indicadores"][0] == {
        "codigo": "selic",
        "nome": "Selic meta",
        "valor": "15,00% ao ano",
        "data": "03/12/2026",
    }
    assert d["indicadores"][2]["valor"] == "0,56% no mês"
    assert d["indicadores"][2]["data"] == "11/2026"
    assert d["indicadores"][2]["acumulado_12m"] == "4,50%"
    assert d["ativos"][0]["ultimo"] == "128.345,67"
    assert d["ativos"][0]["variacao_dia"] == "+0,52%"
    assert d["ativos"][1]["variacao_12m"] is None
    json.dumps(d)  # vai para fatos_json
    texto = fatos.texto()
    assert "Ibovespa (^BVSP): 128.345,67 em 03/12/2026; dia +0,52%; 12 meses +10,30%" in texto
    assert "- Copom mantém juros em reunião fictícia" in texto


def test_manchetes_limitadas_limpas_e_sem_repeticao():
    titulos = ["  Linha\ncom\tcontrole  "] * 3 + [f"M{i} " + "x" * 300 for i in range(20)]
    fatos = montar_fatos(HOJE, [], [], titulos)
    assert len(fatos.manchetes) == MAX_MANCHETES
    assert fatos.manchetes[0] == "Linha com controle"
    assert all(len(m) <= TAMANHO_MAXIMO_MANCHETE for m in fatos.manchetes)
    assert fatos.manchetes[1].endswith("…")


def test_ativos_limitados():
    ativos = [AtivoAtual(f"T{i}", f"Ativo {i}", 10000, HOJE) for i in range(30)]
    assert len(montar_fatos(HOJE, [], ativos, []).ativos) == MAX_ATIVOS


# ------------------------------------------------------------------ orcamento (RNF-04)


def test_orcamento_de_tokens_no_pior_caso():
    indicadores = [
        IndicadorAtual(
            i.codigo,
            i.nome,
            i.periodicidade,
            -9_999_999_999,
            date(2026, 12, 31),
            -9_999_999_999 if i.periodicidade is Periodicidade.MENSAL else None,
        )
        for i in INDICADORES_BCB
    ]
    ativos = [
        AtivoAtual(
            f"ABCDEFGHIJKL{i:03d}",
            "N" * 80,
            999_999_999_999_999,
            date(2026, 12, 31),
            -9_999_999_999,
            -9_999_999_999,
        )
        for i in range(30)
    ]
    manchetes = [f"{i} " + "Ç" * 200 for i in range(8)]

    fatos, prompt = montar_prompt(montar_fatos(HOJE, indicadores, ativos, manchetes))

    assert len(fatos.manchetes) == 8  # coube sem descartar nada
    assert all(len(m) == TAMANHO_MAXIMO_MANCHETE for m in fatos.manchetes)
    assert len(fatos.ativos) == MAX_ATIVOS
    assert len(fatos.indicadores) == len(INDICADORES_BCB)
    assert prompt.tokens_estimados == estimar_tokens(prompt.sistema, prompt.fatos)
    assert prompt.tokens_estimados <= LIMITE_TOKENS_PROMPT
    assert prompt.tokens_estimados + TOKENS_SAIDA < 2048  # contexto -c 2048


def test_estimativa_4_caracteres_por_token():
    assert estimar_tokens("") == 0
    assert estimar_tokens("abcd") == 1
    assert estimar_tokens("abcde") == 2
    assert estimar_tokens("ab", "cd") == 1


# ------------------------------------------------------------------ validacao


def test_interpretar_frases():
    assert interpretar_frases('{"frases": ["Uma.", "Duas."]}') == ["Uma.", "Duas."]
    assert interpretar_frases('<think>x</think>```json\n{"frases": ["A."]}\n```') == ["A."]
    assert interpretar_frases("texto solto") is None
    assert interpretar_frases('{"frases": []}') is None
    assert interpretar_frases('{"frases": ["a", "b", "c", "d"]}') is None
    assert interpretar_frases('{"frases": [1]}') is None
    assert interpretar_frases('{"frases": ["  "]}') is None
    assert interpretar_frases('{"outra": ["a"]}') is None
    assert interpretar_frases('{"frases": ["' + "a" * 401 + '"]}') is None
    assert interpretar_frases("[1, 2]") is None


def test_numeros_conferem_literalmente():
    fatos = _fatos().texto()
    assert numeros_conferem("A Selic segue em 15,00% e o Ibovespa fechou em 128.345,67.", fatos)
    assert numeros_conferem("O Ibovespa subiu +0,52% e o dólar caiu -0,10%.", fatos)
    assert numeros_conferem("Sem números.", fatos)
    assert not numeros_conferem("A Selic está em 15%.", fatos)  # nao e literal (15,00)
    assert not numeros_conferem("O Ibovespa fechou em 128.345.", fatos)
    assert not numeros_conferem("O Ibovespa caiu -0,52%.", fatos)  # sinal trocado
    assert not numeros_conferem("Alta de 7,77%.", fatos)
    assert not numeros_conferem("Alta de ٣%.", fatos)  # digito nao ASCII


def test_ia_que_inventa_numero_vira_deterministico():
    fatos = _fatos()
    r = escolher_texto(fatos, '{"frases": ["O Ibovespa subiu 987,65% hoje."]}')
    assert r.origem is OrigemBriefing.DETERMINISTICO
    assert r.motivo == "numero_fora_dos_fatos"
    assert r.texto == texto_deterministico(fatos)
    assert "987,65" not in r.texto


def test_ia_valida_e_json_invalido_e_offline():
    fatos = _fatos()
    ok = escolher_texto(fatos, '{"frases": ["Selic em 15,00% ao ano.", "Dólar a 5,43."]}')
    assert (ok.origem, ok.texto) == (OrigemBriefing.IA, "Selic em 15,00% ao ano. Dólar a 5,43.")
    assert escolher_texto(fatos, "nada de json").motivo == "json_invalido"
    off = escolher_texto(fatos, None)
    assert (off.origem, off.motivo) == (OrigemBriefing.DETERMINISTICO, "ia_indisponivel")


def test_texto_deterministico_so_tem_numeros_dos_fatos():
    fatos = _fatos()
    texto = texto_deterministico(fatos)
    assert texto.startswith("Resumo de mercado de 04/12/2026.")
    assert "Selic meta: 15,00% ao ano (03/12/2026)." in texto
    assert "Copom mantém juros" in texto
    assert numeros_conferem(texto, fatos.texto())


def test_texto_deterministico_sem_dados():
    fatos = montar_fatos(HOJE, [], [], [])
    assert fatos.vazio
    assert "ainda não há dados" in texto_deterministico(fatos)
