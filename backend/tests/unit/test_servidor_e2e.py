"""O servidor do E2E (rede de mercado ficticia) nunca roda fora de um banco temporario."""

import tempfile
from pathlib import Path

import pytest
from mercado_ficticio import FEED_FICTICIO, RedeFicticia
from servidor_e2e import coletar_pendentes, exigir_ambiente_de_teste, preparar

from assistente.adaptadores.sqlite.repositorios import abrir_banco_da_config
from assistente.config import carregar_config
from assistente.portas.fila import TIPO_COLETAR_MERCADO, StatusTarefa


def _config(db: Path, host: str = "127.0.0.1"):
    return carregar_config({"ASSISTENTE_DB_PATH": str(db), "ASSISTENTE_HOST": host})


def test_recusa_banco_fora_da_pasta_temporaria():
    fora = Path(__file__).resolve().parents[2] / "exemplos" / "dev.db"
    with pytest.raises(SystemExit, match="pasta temporaria"):
        exigir_ambiente_de_teste(_config(fora))


def test_recusa_host_que_nao_e_loopback(tmp_path):
    with pytest.raises(SystemExit, match="loopback"):
        exigir_ambiente_de_teste(_config(tmp_path / "e2e.db", host="0.0.0.0"))


def test_aceita_banco_temporario_no_loopback(tmp_path):
    assert Path(tempfile.gettempdir()).resolve() in (tmp_path / "x.db").resolve().parents
    exigir_ambiente_de_teste(_config(tmp_path / "e2e.db"))


def test_preparar_coleta_so_com_a_rede_ficticia_e_atende_novos_pedidos(tmp_path):
    config = _config(tmp_path / "e2e.db")
    rede = RedeFicticia()
    fontes = rede.fontes()
    preparar(config, fontes)
    banco = abrir_banco_da_config(config)
    try:
        assert [f.url for f in banco.mercado.listar_fontes()] == [FEED_FICTICIO]
        assert banco.mercado.ultimo_sucesso() is not None
        assert banco.mercado.ultimo_briefing() is not None
        # um "Atualizar agora" e atendido; a classificacao nao e tocada
        tarefa = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
        assert coletar_pendentes(banco, fontes) == 1
        assert banco.fila.obter_tarefa(tarefa).status is StatusTarefa.CONCLUIDA
    finally:
        banco.fechar()
    assert rede.requisicoes
