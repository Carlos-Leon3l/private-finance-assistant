"""Normalizacoes de texto de descricao de transacoes.

Ha duas normalizacoes independentes:

- `normalizar_para_hash_v1`: CONGELADA, usada para deduplicacao (RF-03).
- `normalizar_para_regra`: usada para casar/derivar regras de categoria (RF-05/RF-06),
  pode evoluir sem afetar os hashes ja gravados.
"""

import unicodedata

__all__ = [
    "TERMOS_GENERICOS",
    "derivar_padrao_regra",
    "normalizar_para_hash_v1",
    "normalizar_para_regra",
]

TERMOS_GENERICOS: frozenset[str] = frozenset(
    {
        "PIX",
        "TED",
        "DOC",
        "TRANSF",
        "TRANSFERENCIA",
        "COMPRA",
        "CARTAO",
        "DEBITO",
        "CREDITO",
        "PAGAMENTO",
        "PAG",
        "ENVIADO",
        "RECEBIDO",
        "ELO",
        "VISA",
        "MASTER",
    }
)

TAMANHO_MINIMO_PADRAO = 4


def _sem_acentos(s: str) -> str:
    decomposto = unicodedata.normalize("NFKD", s)
    return "".join(c for c in decomposto if not unicodedata.combining(c))


def normalizar_para_hash_v1(s: str) -> str:
    """Normalizacao CONGELADA usada no `descricao_hash` da deduplicacao de CSV (RF-03).

    ATENCAO: esta funcao NUNCA pode mudar. Qualquer alteracao de comportamento
    muda os hashes de transacoes ja importadas e quebra a idempotencia
    (reimportar o mesmo extrato criaria duplicatas). Se for preciso outra
    normalizacao, crie `normalizar_para_hash_v2` e um novo prefixo de hash
    (`csv-v2`). Os vetores fixos em `tests/unit/dominio/test_normalizacao.py`
    protegem este contrato.

    Passos: NFKD -> remove marcas combinantes (acentos) -> maiusculas ->
    colapsa qualquer espaco em branco em um espaco -> remove espacos das pontas.
    """
    return " ".join(_sem_acentos(s).upper().split())


def normalizar_para_regra(s: str) -> str:
    """Normalizacao para regras: como a v1, mas mantem apenas letras.

    Digitos, datas (`12/03`, `2024-03-12`) e pontuacao viram espaco; depois os
    espacos sao colapsados. Ex.: `"Pix*Mercado 12/03 nº123"` -> `"PIX MERCADO NO"`.
    """
    base = normalizar_para_hash_v1(s)
    so_letras = "".join(c if c.isalpha() else " " for c in base)
    return " ".join(so_letras.split())


def derivar_padrao_regra(descricao: str) -> str | None:
    """Deriva o padrao de uma regra a partir da descricao de uma transacao (RF-06).

    Aplica `normalizar_para_regra`, remove os `TERMOS_GENERICOS` e devolve o
    restante. Se sobrarem menos de 4 caracteres (sem contar espacos), devolve
    None: a regra seria generica demais.
    """
    tokens = [t for t in normalizar_para_regra(descricao).split() if t not in TERMOS_GENERICOS]
    padrao = " ".join(tokens)
    if len(padrao.replace(" ", "")) < TAMANHO_MINIMO_PADRAO:
        return None
    return padrao
