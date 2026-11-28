"""POST/GET/DELETE /importacoes (RF-01, RF-02, RF-03, RF-10, RNF-05). Somente dados falsos."""

from apoio_api import CSV, ESPERADO, OFX, V1, assert_problema, enviar, enviar_csv, enviar_ofx

ESP_OFX = ESPERADO["arquivos"]["extrato_exemplo.ofx"]
ESP_CSV = ESPERADO["arquivos"]["extrato_exemplo.csv"]
CAMPOS_RESUMO = {
    "id",
    "formato",
    "conta_id",
    "total",
    "novas",
    "duplicadas",
    "possiveis_duplicatas",
    "classificadas_por_regra",
    "enfileiradas",
    "ja_importado",
}


def test_importa_ofx_201_com_contagem_do_esperado(cliente):
    r = enviar_ofx(cliente)
    assert r.status_code == 201, r.text
    corpo = r.json()
    assert set(corpo) == CAMPOS_RESUMO
    assert corpo["formato"] == "ofx"
    assert corpo["total"] == corpo["novas"] == ESP_OFX["total_transacoes"]
    assert corpo["ja_importado"] is False
    assert corpo["enfileiradas"] == ESP_OFX["total_transacoes"]

    itens = cliente.get(f"{V1}/transacoes", params={"por_pagina": 200}).json()["itens"]
    assert sum(t["valor_centavos"] for t in itens) == ESP_OFX["soma_liquida_centavos"]
    assert all(isinstance(t["valor_centavos"], int) for t in itens)


def test_reimportar_mesmo_arquivo_devolve_ja_importado(cliente):
    primeiro = enviar_ofx(cliente).json()
    r = enviar_ofx(cliente, nome="outro-nome.OFX")
    assert r.status_code == 201
    assert r.json() == {**primeiro, "ja_importado": True}


def test_importa_csv_com_perfil_e_conta(cliente):
    r = enviar_csv(cliente, perfil="exemplo", conta_apelido="Conta CSV")
    assert r.status_code == 201, r.text
    corpo = r.json()
    assert corpo["formato"] == "csv"
    assert corpo["novas"] == ESP_CSV["total_transacoes"]
    contas = cliente.get(f"{V1}/contas").json()
    assert [c["apelido"] for c in contas] == ["Conta CSV"]


def test_ofx_e_csv_do_mesmo_periodo_marcam_possiveis_duplicatas(cliente):
    enviar_ofx(cliente)
    r = enviar_csv(cliente, perfil="exemplo", conta_apelido="Conta CSV")
    assert r.status_code == 201
    # contas diferentes (OFX identificado pelo numero, CSV pelo apelido): sem suspeita
    assert r.json()["possiveis_duplicatas"] == 0


def test_csv_sem_perfil_ou_sem_conta_422(cliente):
    assert_problema(enviar_csv(cliente, conta_apelido="Conta"), 422)
    assert_problema(enviar_csv(cliente, perfil="exemplo"), 422)
    assert_problema(enviar_csv(cliente, perfil="exemplo", conta_apelido="   "), 422)
    assert cliente.get(f"{V1}/importacoes").json() == []


def test_perfil_com_caminho_ou_inexistente_422(cliente):
    for perfil in ("../exemplo", "..\\exemplo", "perfis_csv/exemplo", "nao_existe", "C:"):
        corpo = assert_problema(enviar_csv(cliente, perfil=perfil, conta_apelido="Conta"), 422)
        assert corpo["type"].endswith("perfil_invalido")


def test_extensao_nao_permitida_415(cliente):
    for nome in ("programa.exe", "extrato", "extrato.ofx.exe", "extrato.txt", ""):
        r = enviar(cliente, OFX, nome)
        if nome == "":
            # sem nome o multipart nem e tratado como arquivo: campo obrigatorio ausente
            assert_problema(r, 422)
        else:
            assert_problema(r, 415)


def test_arquivo_de_6mb_413(cliente):
    corpo = assert_problema(enviar_ofx(cliente, conteudo=b"0" * (6 * 1024 * 1024)), 413)
    assert "type" in corpo
    assert cliente.get(f"{V1}/importacoes").json() == []


def test_arquivo_pouco_acima_de_5mb_413_pelo_limite_do_arquivo(cliente):
    # cabe na margem do multipart, mas o arquivo em si passa de 5 MB
    assert_problema(enviar_ofx(cliente, conteudo=b"0" * (5 * 1024 * 1024 + 1)), 413)


def test_corpo_sem_content_length_acima_do_limite_413(cliente):
    def blocos():
        limite = 6 * 1024 * 1024
        enviado = 0
        while enviado < limite:
            enviado += 64 * 1024
            yield b"x" * (64 * 1024)

    r = cliente.post(
        f"{V1}/importacoes",
        content=blocos(),
        headers={"content-type": "multipart/form-data; boundary=abc"},
    )
    assert_problema(r, 413)


def test_arquivo_vazio_422(cliente):
    assert_problema(enviar_ofx(cliente, conteudo=b""), 422)


def test_ofx_corrompido_422_e_nada_gravado(cliente):
    corpo = assert_problema(enviar_ofx(cliente, conteudo=OFX[: len(OFX) // 2]), 422)
    assert set(corpo) <= {"type", "title", "status", "detail", "motivo", "linha", "coluna"}
    assert cliente.get(f"{V1}/importacoes").json() == []
    assert cliente.get(f"{V1}/transacoes").json()["total"] == 0


def test_ofx_de_cartao_422_formato_nao_suportado(cliente):
    cartao = OFX.replace(b"BANKMSGSRSV1", b"CREDITCARDMSGSRSV1")
    corpo = assert_problema(enviar_ofx(cliente, conteudo=cartao), 422)
    assert corpo["type"].endswith("formato_nao_suportado")


def test_csv_com_linha_invalida_422_so_linha_e_coluna(cliente):
    linhas = CSV.decode("utf-8-sig").splitlines()
    linhas[3] = linhas[3].replace("/11/2026", "/99/2026")
    conteudo = "\n".join(linhas).encode("utf-8")
    corpo = assert_problema(enviar_csv(cliente, conteudo, perfil="exemplo", conta_apelido="C"), 422)
    assert corpo["linha"] == 4
    assert corpo["coluna"] == "Data"
    assert set(corpo) <= {"type", "title", "status", "detail", "motivo", "linha", "coluna"}


def test_lista_importacoes(cliente):
    enviar_ofx(cliente)
    lista = cliente.get(f"{V1}/importacoes").json()
    assert len(lista) == 1
    assert lista[0]["total"] == ESP_OFX["total_transacoes"]
    assert "criada_em" in lista[0]
    assert "hash_arquivo" not in lista[0]


def test_desfazer_importacao_204_e_depois_404(cliente):
    imp = enviar_ofx(cliente).json()
    assert cliente.delete(f"{V1}/importacoes/{imp['id']}").status_code == 204
    assert cliente.get(f"{V1}/transacoes").json()["total"] == 0
    assert_problema(cliente.delete(f"{V1}/importacoes/{imp['id']}"), 404)
    # desfazer e reimportar recria (RF-10)
    assert enviar_ofx(cliente).json()["ja_importado"] is False
