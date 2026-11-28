"""Gera os arquivos de exemplo 100% FALSOS em `exemplos/` (deterministico).

Banco inventado "Banco Exemplo" (BANKID 999), conta 00012345-6, comerciantes
inventados. Nenhum dado real. Somente biblioteca padrao.

Uso (a partir da raiz do repositorio):
    python scripts/gerar_exemplos.py             # grava os arquivos em exemplos/
    python scripts/gerar_exemplos.py --verificar # regenera em pasta temporaria e
                                                 # compara byte a byte (exit 1 se diferir)
"""

import json
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / "exemplos"

BANKID = "999"
ACCTID = "00012345-6"
SALDO_INICIAL = 500000  # centavos, antes da primeira transacao de 2026-10-01

TIPO_CATEGORIA = {
    "Mercado": "saida",
    "Restaurantes e Delivery": "saida",
    "Transporte": "saida",
    "Moradia": "saida",
    "Contas da Casa": "saida",
    "Saúde": "saida",
    "Educação": "saida",
    "Lazer": "saida",
    "Assinaturas": "saida",
    "Compras": "saida",
    "Impostos e Taxas": "saida",
    "Fatura do Cartão": "saida",
    "Outros": "saida",
    "Salário e Renda": "entrada",
    "Outras Entradas": "entrada",
    "Transferências entre Contas": "neutra",
    "Investimentos": "neutra",
}

# (data AAAA-MM-DD, descricao, valor em centavos, categoria_esperada)
TRANSACOES = [
    # ---- Outubro de 2026 (no vermelho) ----
    ("2026-10-01", "CRED SALARIO EMPRESA FICTICIA LTDA", 380000, "Salário e Renda"),
    ("2026-10-01", "PAGTO ALUGUEL IMOB EXEMPLO", -140000, "Moradia"),
    ("2026-10-02", "SUPERMERCADO BOM PRECO", -23850, "Mercado"),
    ("2026-10-03", "PIX ENVIADO JOAO SILVA", -5000, "Outros"),
    ("2026-10-03", "UBER *TRIP", -2190, "Transporte"),
    ("2026-10-04", "PADARIA SÃO JOSÉ", -1850, "Restaurantes e Delivery"),
    ("2026-10-05", "NETFLIX.COM", -3990, "Assinaturas"),
    ("2026-10-05", "CAFE DO PONTO", -1200, "Restaurantes e Delivery"),
    ("2026-10-06", "ENERGIA ELETRICA CIA LUZ", -18740, "Contas da Casa"),
    ("2026-10-07", "FARMACIA SAUDE TOTAL", -8960, "Saúde"),
    ("2026-10-08", "APLICACAO CDB BANCO EXEMPLO", -50000, "Investimentos"),
    ("2026-10-09", "SUPERMERCADO BOM PRECO", -31275, "Mercado"),
    ("2026-10-10", "PIX ENVIADO MARIA OLIVEIRA", -15000, "Outros"),
    ("2026-10-11", "IFOOD *RESTAURANTE", -6490, "Restaurantes e Delivery"),
    ("2026-10-12", "COMPRA LOJA MODA ONLINE", -29900, "Compras"),
    ("2026-10-14", "ESTORNO COMPRA LOJA MODA ONLINE", 9900, "Compras"),
    (
        "2026-10-15",
        "TRANSF ENTRE CONTAS PROPRIAS",
        -30000,
        "Transferências entre Contas",
    ),
    ("2026-10-16", "CURSO INGLES ESCOLA EXEMPLO", -45000, "Educação"),
    ("2026-10-17", "UBER *TRIP", -1830, "Transporte"),
    ("2026-10-18", "CINEMA CINE EXEMPLO", -5600, "Lazer"),
    ("2026-10-19", "AGUA SANEAMENTO EXEMPLO", -9420, "Contas da Casa"),
    ("2026-10-20", "SUPERMERCADO BOM PRECO", -27690, "Mercado"),
    ("2026-10-21", "PIX RECEBIDO ANA COSTA", 12000, "Outras Entradas"),
    ("2026-10-22", "SPOTIFY", -2190, "Assinaturas"),
    ("2026-10-23", "TARIFA PACOTE SERVICOS", -4990, "Impostos e Taxas"),
    ("2026-10-25", "PAGTO FATURA CARTAO BANCO EXEMPLO", -185000, "Fatura do Cartão"),
    ("2026-10-27", "POSTO COMBUSTIVEL RODOVIA", -22000, "Transporte"),
    ("2026-10-29", "INTERNET FIBRA EXEMPLO", -11990, "Contas da Casa"),
    ("2026-10-30", "RESTAURANTE SABOR CASEIRO", -8750, "Restaurantes e Delivery"),
    # ---- Novembro de 2026 (nao esta no vermelho) ----
    ("2026-11-01", "CRED SALARIO EMPRESA FICTICIA LTDA", 520000, "Salário e Renda"),
    ("2026-11-01", "PAGTO ALUGUEL IMOB EXEMPLO", -140000, "Moradia"),
    ("2026-11-03", "SUPERMERCADO BOM PRECO", -26430, "Mercado"),
    ("2026-11-03", "UBER *TRIP", -2450, "Transporte"),
    ("2026-11-04", "PADARIA SÃO JOSÉ", -2140, "Restaurantes e Delivery"),
    ("2026-11-05", "NETFLIX.COM", -3990, "Assinaturas"),
    ("2026-11-06", "CAFE DO PONTO", -1200, "Restaurantes e Delivery"),
    ("2026-11-06", "CAFE DO PONTO", -1200, "Restaurantes e Delivery"),
    ("2026-11-07", "ENERGIA ELETRICA CIA LUZ", -17920, "Contas da Casa"),
    ("2026-11-08", "PIX ENVIADO JOAO SILVA", -5000, "Outros"),
    ("2026-11-09", "PIX ENVIADO CARLA MENDES", -12000, "Outros"),
    ("2026-11-10", "FARMACIA SAUDE TOTAL", -4590, "Saúde"),
    ("2026-11-12", "SUPERMERCADO BOM PRECO", -29815, "Mercado"),
    ("2026-11-13", "IFOOD *RESTAURANTE", -5290, "Restaurantes e Delivery"),
    ("2026-11-14", "APLICACAO CDB BANCO EXEMPLO", -100000, "Investimentos"),
    ("2026-11-15", "SPOTIFY", -2190, "Assinaturas"),
    ("2026-11-16", "FARMACIA SAUDE TOTAL", -3490, "Saúde"),
    ("2026-11-17", "PIX RECEBIDO ANA COSTA", 8000, "Outras Entradas"),
    ("2026-11-18", "AGUA SANEAMENTO EXEMPLO", -9150, "Contas da Casa"),
    ("2026-11-19", "CINEMA CINE EXEMPLO", -7200, "Lazer"),
    ("2026-11-20", "UBER *TRIP", -1990, "Transporte"),
    ("2026-11-21", "PAGTO FATURA CARTAO BANCO EXEMPLO", -142000, "Fatura do Cartão"),
    ("2026-11-22", "INTERNET FIBRA EXEMPLO", -11990, "Contas da Casa"),
    ("2026-11-23", "CURSO INGLES ESCOLA EXEMPLO", -45000, "Educação"),
    (
        "2026-11-24",
        "TRANSF ENTRE CONTAS PROPRIAS",
        30000,
        "Transferências entre Contas",
    ),
    ("2026-11-25", "RESTAURANTE SABOR CASEIRO", -9200, "Restaurantes e Delivery"),
    ("2026-11-26", "POSTO COMBUSTIVEL RODOVIA", -19800, "Transporte"),
]

PERFIL_TOML = """\
# Perfil de CSV de exemplo (dados falsos) para exemplos/extrato_exemplo.csv.
# Chaves simples; comentarios explicam cada uma.

# Separador de campos do CSV.
separador = ";"

# Encoding do arquivo (utf-8, utf-8-sig, latin-1).
encoding = "utf-8-sig"

# Formato das datas (strptime).
formato_data = "%d/%m/%Y"

# Separador decimal e separador de milhar dos valores (ex.: "-R$ 1.234,56").
decimal = ","
milhar = "."

# Linhas a ignorar antes do cabecalho.
pular_linhas = 0

# O arquivo tem linha de cabecalho?
tem_cabecalho = true

# Nome das colunas no cabecalho do CSV.
[colunas]
data = "Data"
descricao = "Descrição"
valor = "Valor"
saldo = "Saldo"
"""


def mes_de(data: str) -> str:
    return data[:7]


def brl(centavos: int) -> str:
    sinal = "-" if centavos < 0 else ""
    reais, cents = divmod(abs(centavos), 100)
    return f"{sinal}R$ {reais:,}".replace(",", ".") + f",{cents:02d}"


def decimal_ofx(centavos: int) -> str:
    sinal = "-" if centavos < 0 else ""
    reais, cents = divmod(abs(centavos), 100)
    return f"{sinal}{reais}.{cents:02d}"


def sem_hifens(iso: str) -> str:
    return iso.replace("-", "")


def com_saldo() -> list[dict]:
    saldo = SALDO_INICIAL
    itens = []
    for i, (data, desc, valor, cat) in enumerate(
        sorted(TRANSACOES, key=lambda t: t[0])
    ):
        saldo += valor
        itens.append(
            {
                "data": data,
                "descricao": desc,
                "valor_centavos": valor,
                "categoria_esperada": cat,
                "saldo_centavos": saldo,
                "fitid": f"{sem_hifens(data)}{i + 1:04d}",
            }
        )
    return itens


def gerar_ofx(itens: list[dict]) -> bytes:
    ultimo = itens[-1]
    linhas = [
        "OFXHEADER:100",
        "DATA:OFXSGML",
        "VERSION:102",
        "SECURITY:NONE",
        "ENCODING:USASCII",
        "CHARSET:1252",
        "COMPRESSION:NONE",
        "OLDFILEUID:NONE",
        "NEWFILEUID:NONE",
        "",
        "<OFX>",
        "<SIGNONMSGSRSV1>",
        "<SONRS>",
        "<STATUS>",
        "<CODE>0",
        "<SEVERITY>INFO",
        "</STATUS>",
        f"<DTSERVER>{sem_hifens(ultimo['data'])}120000[-3:BRT]",
        "<LANGUAGE>POR",
        "</SONRS>",
        "</SIGNONMSGSRSV1>",
        "<BANKMSGSRSV1>",
        "<STMTTRNRS>",
        "<TRNUID>1",
        "<STATUS>",
        "<CODE>0",
        "<SEVERITY>INFO",
        "</STATUS>",
        "<STMTRS>",
        "<CURDEF>BRL",
        "<BANKACCTFROM>",
        f"<BANKID>{BANKID}",
        f"<ACCTID>{ACCTID}",
        "<ACCTTYPE>CHECKING",
        "</BANKACCTFROM>",
        "<BANKTRANLIST>",
        f"<DTSTART>{sem_hifens(itens[0]['data'])}000000[-3:BRT]",
        f"<DTEND>{sem_hifens(ultimo['data'])}235959[-3:BRT]",
    ]
    for t in itens:
        linhas += [
            "<STMTTRN>",
            f"<TRNTYPE>{'CREDIT' if t['valor_centavos'] > 0 else 'DEBIT'}",
            f"<DTPOSTED>{sem_hifens(t['data'])}120000[-3:BRT]",
            f"<TRNAMT>{decimal_ofx(t['valor_centavos'])}",
            f"<FITID>{t['fitid']}",
            f"<MEMO>{t['descricao']}",
            "</STMTTRN>",
        ]
    linhas += [
        "</BANKTRANLIST>",
        "<LEDGERBAL>",
        f"<BALAMT>{decimal_ofx(ultimo['saldo_centavos'])}",
        f"<DTASOF>{sem_hifens(ultimo['data'])}235959[-3:BRT]",
        "</LEDGERBAL>",
        "</STMTRS>",
        "</STMTTRNRS>",
        "</BANKMSGSRSV1>",
        "</OFX>",
    ]
    return ("\n".join(linhas) + "\n").encode("cp1252")


def gerar_csv(itens: list[dict]) -> bytes:
    linhas = ["Data;Descrição;Valor;Saldo"]
    for t in itens:
        if mes_de(t["data"]) != "2026-11":
            continue
        a, m, dia = t["data"].split("-")
        linhas.append(
            f"{dia}/{m}/{a};{t['descricao']};{brl(t['valor_centavos'])};{brl(t['saldo_centavos'])}"
        )
    return ("\n".join(linhas) + "\n").encode("utf-8-sig")


def resumo_arquivo(itens: list[dict], ledger: dict) -> dict:
    return {
        "total_transacoes": len(itens),
        "soma_creditos_centavos": sum(
            t["valor_centavos"] for t in itens if t["valor_centavos"] > 0
        ),
        "soma_debitos_centavos": sum(
            t["valor_centavos"] for t in itens if t["valor_centavos"] < 0
        ),
        "soma_liquida_centavos": sum(t["valor_centavos"] for t in itens),
        "saldo_ledger": ledger,
        "transacoes": [
            {
                "data": t["data"],
                "descricao": t["descricao"],
                "valor_centavos": t["valor_centavos"],
                "categoria_esperada": t["categoria_esperada"],
            }
            for t in itens
        ],
    }


def resumo_mes(itens: list[dict]) -> dict:
    por_cat: dict[str, int] = {}
    entradas = saidas = neutras = 0
    for t in itens:
        cat, v = t["categoria_esperada"], t["valor_centavos"]
        tipo = TIPO_CATEGORIA[cat]
        if tipo == "saida":
            saidas += -v
            por_cat[cat] = por_cat.get(cat, 0) - v
        elif tipo == "entrada":
            entradas += v
            por_cat[cat] = por_cat.get(cat, 0) + v
        else:
            neutras += v
            por_cat[cat] = por_cat.get(cat, 0) + v
    return {
        "entradas_centavos": entradas,
        "saidas_centavos": saidas,
        "neutras_centavos": neutras,
        "saldo_mes_centavos": entradas - saidas,
        "no_vermelho": saidas > entradas,
        "por_categoria": dict(sorted(por_cat.items())),
    }


def gerar_esperado(itens: list[dict]) -> bytes:
    nov = [t for t in itens if mes_de(t["data"]) == "2026-11"]
    ledger = {"valor_centavos": itens[-1]["saldo_centavos"], "data": itens[-1]["data"]}
    ledger_csv = {"valor_centavos": nov[-1]["saldo_centavos"], "data": nov[-1]["data"]}
    doc = {
        "_notas": [
            "Dados 100% falsos (Banco Exemplo, BANKID 999). Valores em centavos inteiros.",
            "soma_debitos_centavos e negativa (soma com sinal).",
            "Por mes, assume cada transacao na categoria_esperada.",
            "saidas/entradas e por_categoria de tipo saida/entrada sao liquidos e positivos.",
            "neutras e por_categoria de tipo neutra sao somas com sinal.",
            "no_vermelho = saidas > entradas (neutras excluidas).",
        ],
        "conta": {"banco": "Banco Exemplo", "bankid": BANKID, "acctid": ACCTID},
        "arquivos": {
            "extrato_exemplo.ofx": resumo_arquivo(itens, ledger),
            "extrato_exemplo.csv": resumo_arquivo(nov, ledger_csv),
        },
        "meses": {
            "2026-10": resumo_mes([t for t in itens if mes_de(t["data"]) == "2026-10"]),
            "2026-11": resumo_mes(nov),
        },
    }
    return (json.dumps(doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def autoverificar(itens: list[dict], esperado: bytes) -> list[str]:
    erros = []
    doc = json.loads(esperado.decode("utf-8"))
    for nome, arq in doc["arquivos"].items():
        trs = arq["transacoes"]
        if arq["total_transacoes"] != len(trs):
            erros.append(f"{nome}: total_transacoes divergente")
        cred = sum(t["valor_centavos"] for t in trs if t["valor_centavos"] > 0)
        deb = sum(t["valor_centavos"] for t in trs if t["valor_centavos"] < 0)
        if cred != arq["soma_creditos_centavos"] or deb != arq["soma_debitos_centavos"]:
            erros.append(f"{nome}: somas divergentes")
    for mes, m in doc["meses"].items():
        trs = [t for t in itens if mes_de(t["data"]) == mes]
        if m["saldo_mes_centavos"] != m["entradas_centavos"] - m["saidas_centavos"]:
            erros.append(f"{mes}: saldo_mes divergente")
        if m["no_vermelho"] != (m["saidas_centavos"] > m["entradas_centavos"]):
            erros.append(f"{mes}: no_vermelho divergente")
        liquido = sum(t["valor_centavos"] for t in trs)
        if (
            liquido
            != m["entradas_centavos"] - m["saidas_centavos"] + m["neutras_centavos"]
        ):
            erros.append(f"{mes}: soma das transacoes diverge dos totais do mes")
    if not doc["meses"]["2026-10"]["no_vermelho"]:
        erros.append("outubro deveria estar no vermelho")
    if doc["meses"]["2026-11"]["no_vermelho"]:
        erros.append("novembro nao deveria estar no vermelho")
    if len({t["fitid"] for t in itens}) != len(itens):
        erros.append("FITID duplicado")
    return erros


def gerar_todos() -> dict[str, bytes]:
    itens = com_saldo()
    esperado = gerar_esperado(itens)
    erros = autoverificar(itens, esperado)
    if erros:
        raise SystemExit("Autoverificacao falhou: " + "; ".join(erros))
    return {
        "extrato_exemplo.ofx": gerar_ofx(itens),
        "extrato_exemplo.csv": gerar_csv(itens),
        "perfis_csv/exemplo.toml": PERFIL_TOML.encode("utf-8"),
        "esperado.json": esperado,
    }


def gravar(base: Path, arquivos: dict[str, bytes]) -> None:
    for rel, conteudo in arquivos.items():
        alvo = base / rel
        alvo.parent.mkdir(parents=True, exist_ok=True)
        alvo.write_bytes(conteudo)


def main(argv: list[str]) -> int:
    arquivos = gerar_todos()
    if "--verificar" in argv:
        with tempfile.TemporaryDirectory() as tmp:
            gravar(Path(tmp), arquivos)
            difs = []
            for rel in arquivos:
                gerado = (Path(tmp) / rel).read_bytes()
                atual = DESTINO / rel
                if not atual.exists() or atual.read_bytes() != gerado:
                    difs.append(rel)
        if difs:
            print("DIFERENCAS: " + ", ".join(difs))
            return 1
        print("OK: exemplos/ identico ao gerado.")
        return 0
    gravar(DESTINO, arquivos)
    print(f"Gerado em {DESTINO}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
