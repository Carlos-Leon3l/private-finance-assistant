"""Fumaca do redator do briefing com a IA local real (manual):
`pytest -m ia_local tests/fumaca/test_redator_fumaca_local.py -q -s`.

Usa somente fatos FICTICIOS de mercado. Informativo: mostra a origem escolhida; exige so
que o orcamento de tokens seja respeitado e que a resposta, se valida, nao invente numero.
"""

from datetime import date

import pytest

from assistente.adaptadores.ia.redator_lmstudio import RedatorLMStudio
from assistente.config import carregar_config
from assistente.dominio.briefing import (
    LIMITE_TOKENS_PROMPT,
    AtivoAtual,
    IndicadorAtual,
    escolher_texto,
    montar_fatos,
    montar_prompt,
    numeros_conferem,
)
from assistente.dominio.mercado import OrigemBriefing, Periodicidade
from assistente.portas.ia import ErroIA

pytestmark = pytest.mark.ia_local


def test_redator_real_com_fatos_ficticios():
    config = carregar_config()
    fatos, prompt = montar_prompt(
        montar_fatos(
            date(2026, 12, 4),
            [
                IndicadorAtual(
                    "selic", "Selic meta", Periodicidade.DIARIA, 150000, date(2026, 12, 3)
                ),
                IndicadorAtual(
                    "ipca", "IPCA", Periodicidade.MENSAL, 5600, date(2026, 11, 1), 45000
                ),
            ],
            [AtivoAtual("^BVSP", "Ibovespa", 1_283_456_700, date(2026, 12, 3), 5200, 103000)],
            ["Copom mantém juros em reunião fictícia", "Bolsa fictícia fecha estável"],
        )
    )
    assert prompt.tokens_estimados <= LIMITE_TOKENS_PROMPT
    with RedatorLMStudio(
        config.ia_url,
        config.ia_modelo,
        timeout=float(config.ia_timeout),
        chave=config.ia_chave,
        prefill=config.ia_prefill,
    ) as redator:
        if not redator.esta_online():
            pytest.skip(f"IA offline em {config.ia_url}")
        try:
            resposta = redator.redigir(prompt.sistema, prompt.fatos, prompt.max_tokens)
        except ErroIA as erro:
            pytest.fail(f"IA falhou: {erro.codigo}")
    resultado = escolher_texto(fatos, resposta)
    print(f"\norigem={resultado.origem.value} motivo={resultado.motivo}\n{resultado.texto}")
    if resultado.origem is OrigemBriefing.IA:
        assert numeros_conferem(resultado.texto, fatos.texto())
