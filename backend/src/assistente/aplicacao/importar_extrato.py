"""Caso de uso: importar um extrato OFX/CSV (RF-01, RF-02, RF-03, RF-05.1).

Fluxo (tudo dentro de UMA transacao do repositorio, tudo ou nada):
hash do arquivo -> ja importado? -> detectar formato -> ler -> conta -> importacao ->
deduplicar/gravar/vincular -> saldos -> regras ativas -> enfileirar o restante -> contadores.

Escopo (Fase 3a, RF-09): `repo` ja vem com o escopo do usuario. "Ja importado" e por
usuario (dois usuarios podem importar o mesmo arquivo), a conta e as regras sao as dele e
as tarefas de classificacao ficam com ele como dono. `hash_unico` nao muda: a formula ja
inclui `conta_id`, que e do usuario.

Privacidade (RNF-01): nenhuma mensagem de erro carrega conteudo do arquivo.
"""

import hashlib
import re
from dataclasses import dataclass, replace

from assistente.aplicacao.escolha_regra import escolher_regra, ordenar_regras
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.fila import TAMANHO_MAXIMO_LOTE, Fila
from assistente.portas.leitor_extrato import ExtratoLido, LeitoresExtrato, TransacaoLida
from assistente.portas.repositorio import (
    ContadoresImportacao,
    Importacao,
    ImportacaoDuplicada,
    Invalido,
    NovaTransacao,
    UnidadeDeTrabalho,
)

__all__ = [
    "ImportacaoInvalida",
    "ResumoImportacao",
    "detectar_formato",
    "hash_unico_csv",
    "hash_unico_ofx",
    "importar_extrato",
]

PREFIXO_OFX = "ofx-v1"
PREFIXO_CSV = "csv-v1"
_JANELA_DETECCAO = 4096


class ImportacaoInvalida(Invalido, ValueError):
    """Pedido de importacao invalido (ex.: CSV sem perfil ou sem `conta_apelido`) - 422."""


@dataclass(frozen=True, slots=True)
class ResumoImportacao:
    id: int
    formato: str
    conta_id: int
    total: int
    novas: int
    duplicadas: int
    possiveis_duplicatas: int
    classificadas_por_regra: int
    enfileiradas: int
    ja_importado: bool = False

    @classmethod
    def de_importacao(cls, importacao: Importacao, ja_importado: bool) -> "ResumoImportacao":
        c = importacao.contadores
        return cls(
            id=importacao.id,
            formato=importacao.formato,
            conta_id=importacao.conta_id,
            total=c.total,
            novas=c.novas,
            duplicadas=c.duplicadas,
            possiveis_duplicatas=c.possiveis_duplicatas,
            classificadas_por_regra=c.classificadas_por_regra,
            enfileiradas=c.enfileiradas,
            ja_importado=ja_importado,
        )


def _sha256(*partes: object) -> str:
    return hashlib.sha256("|".join(str(p) for p in partes).encode("utf-8")).hexdigest()


def hash_unico_ofx(conta_id: int, fitid: str) -> str:
    """RF-03: `sha256("ofx-v1"|conta_id|fitid)`."""
    return _sha256(PREFIXO_OFX, conta_id, fitid)


def hash_unico_csv(
    conta_id: int, data_iso: str, valor_centavos: int, descricao_hash: str, ordinal: int
) -> str:
    """RF-03: `sha256("csv-v1"|conta_id|data|valor_centavos|descricao_hash|ordinal)`."""
    return _sha256(PREFIXO_CSV, conta_id, data_iso, valor_centavos, descricao_hash, ordinal)


def _formato_da_dica(dica: str | None) -> str | None:
    if not dica:
        return None
    texto = dica.strip().lower()
    for formato in ("ofx", "csv"):
        if texto == formato or texto.endswith("." + formato):
            return formato
    return None


def detectar_formato(conteudo: bytes, dica: str | None = None) -> str:
    """`dica` pode ser `"ofx"`, `"csv"` ou um nome de arquivo; sem dica reconhecida,
    decide pelo conteudo: cabecalho `OFXHEADER`/`<?OFX` ou tag `<OFX>` -> OFX; senao CSV."""
    pela_dica = _formato_da_dica(dica)
    if pela_dica is not None:
        return pela_dica
    inicio = bytes(conteudo[:_JANELA_DETECCAO]).lstrip(b"\xef\xbb\xbf \t\r\n").upper()
    if inicio.startswith(b"OFXHEADER") or b"<?OFX" in inicio or b"<OFX>" in inicio:
        return "ofx"
    return "csv"


def _ler(conteudo: bytes, formato: str, leitores: LeitoresExtrato) -> ExtratoLido:
    if formato == "ofx":
        return leitores.ofx.ler(conteudo)
    if leitores.csv is None:
        raise ImportacaoInvalida("CSV exige um perfil de colunas")
    return leitores.csv.ler(conteudo)


def _nova_transacao(
    lida: TransacaoLida,
    conta_id: int,
    importacao_id: int,
    formato: str,
    ordinais: dict[tuple[str, int, str], int],
) -> NovaTransacao:
    descricao_hash = normalizar_para_hash_v1(lida.descricao)
    data_iso = lida.data.isoformat()
    if formato == "ofx":
        if not lida.fitid:
            raise ImportacaoInvalida("transacao OFX sem FITID")
        hash_unico = hash_unico_ofx(conta_id, lida.fitid)
    else:
        chave = (data_iso, lida.valor_centavos, descricao_hash)
        ordinais[chave] = ordinais.get(chave, 0) + 1
        hash_unico = hash_unico_csv(
            conta_id, data_iso, lida.valor_centavos, descricao_hash, ordinais[chave]
        )
    return NovaTransacao(
        conta_id=conta_id,
        importacao_id=importacao_id,
        formato=formato,
        data=lida.data,
        descricao=lida.descricao,
        descricao_hash=descricao_hash,
        descricao_regra=normalizar_para_regra(lida.descricao),
        valor_centavos=lida.valor_centavos,
        hash_unico=hash_unico,
        fitid=lida.fitid if formato == "ofx" else None,
    )


def importar_extrato(
    repo: UnidadeDeTrabalho,
    fila: Fila | None,
    conteudo: bytes,
    formato_detectado_ou_nome: str | None,
    leitores: LeitoresExtrato,
    conta_apelido: str | None,
    *,
    tamanho_lote: int = TAMANHO_MAXIMO_LOTE,
) -> ResumoImportacao:
    """Importa o extrato de forma atomica e devolve o resumo (RF-01..RF-03).

    Arquivo identico ja importado -> resumo original com `ja_importado=True`.
    Erros de leitura (`ErroLeituraExtrato`) e `ImportacaoInvalida` nao gravam nada.

    `leitores` traz os leitores concretos (injetados pela composicao; ver
    `adaptadores.leitores.leitores_extrato`). `leitores.csv` `None` -> CSV recusado.

    `fila` deve ser a fila da MESMA unidade de trabalho (`repo.fila`, mesma sessao e
    conexao), senao o enfileiramento ficaria fora da transacao atomica; `None` usa
    `repo.fila`. Uma fila de outra sessao gera `ValueError`.
    """
    if fila is None:
        fila = repo.fila
    elif fila is not repo.fila:
        raise ValueError("fila deve ser a da mesma unidade de trabalho (repo.fila)")
    if not isinstance(leitores, LeitoresExtrato):
        raise TypeError("leitores deve ser LeitoresExtrato")
    if not isinstance(conteudo, bytes | bytearray):
        raise TypeError("conteudo deve ser bytes")
    if (
        not isinstance(tamanho_lote, int)
        or isinstance(tamanho_lote, bool)
        or not 1 <= tamanho_lote <= TAMANHO_MAXIMO_LOTE
    ):
        raise ValueError(f"tamanho_lote deve estar entre 1 e {TAMANHO_MAXIMO_LOTE}")
    conteudo = bytes(conteudo)
    hash_arquivo = hashlib.sha256(conteudo).hexdigest()
    try:
        with repo.transacao():
            return _importar(
                repo,
                fila,
                conteudo,
                hash_arquivo,
                formato_detectado_ou_nome,
                leitores,
                conta_apelido,
                tamanho_lote=tamanho_lote,
            )
    except ImportacaoDuplicada:
        # Corrida: outra importacao do mesmo arquivo terminou antes desta.
        existente = repo.importacoes.buscar_importacao_por_hash(hash_arquivo)
        if existente is None:
            raise
        return ResumoImportacao.de_importacao(existente, ja_importado=True)


def _importar(
    repo: UnidadeDeTrabalho,
    fila: Fila,
    conteudo: bytes,
    hash_arquivo: str,
    dica: str | None,
    leitores: LeitoresExtrato,
    conta_apelido: str | None,
    *,
    tamanho_lote: int = TAMANHO_MAXIMO_LOTE,
) -> ResumoImportacao:
    existente = repo.importacoes.buscar_importacao_por_hash(hash_arquivo)
    if existente is not None:
        return ResumoImportacao.de_importacao(existente, ja_importado=True)

    formato = detectar_formato(conteudo, dica)
    apelido = (conta_apelido or "").strip() or None
    if formato == "csv" and apelido is None:
        raise ImportacaoInvalida("CSV exige conta_apelido")
    extrato = _ler(conteudo, formato, leitores)
    numero = re.sub(r"[^0-9A-Za-z]", "", extrato.numero_conta or "")
    if formato == "ofx" and not numero and apelido is None:
        raise ImportacaoInvalida("OFX sem numero de conta exige conta_apelido")

    if formato == "ofx":
        conta = repo.contas.obter_ou_criar_conta(extrato.banco or "", extrato.numero_conta, apelido)
    else:
        conta = repo.contas.obter_ou_criar_conta("", None, apelido)
    importacao = repo.importacoes.criar_importacao(conta.id, formato, hash_arquivo)

    regras = ordenar_regras(repo.regras.listar(apenas_ativas=True))
    ordinais: dict[tuple[str, int, str], int] = {}
    novas = duplicadas = possiveis = por_regra = 0
    para_fila: list[int] = []

    for lida in extrato.transacoes:
        nova = _nova_transacao(lida, conta.id, importacao.id, formato, ordinais)
        suspeita = repo.transacoes.existe_em_outro_formato(
            conta.id, nova.data, nova.valor_centavos, formato
        )
        if suspeita:
            nova = replace(nova, possivel_duplicata=True)
        transacao_id, criada = repo.transacoes.inserir_se_nova(nova)
        repo.importacoes.vincular(importacao.id, transacao_id)
        if not criada:
            duplicadas += 1
            continue
        novas += 1
        possiveis += int(suspeita)
        sinal = Sinal.DEBITO if nova.valor_centavos < 0 else Sinal.CREDITO
        regra = escolher_regra(regras, nova.descricao_regra, sinal)
        if regra is not None and repo.transacoes.atualizar_categoria_condicional(
            transacao_id, regra.categoria_id, Origem.REGRA, Estado.CLASSIFICADA
        ):
            por_regra += 1
        else:
            para_fila.append(transacao_id)

    for saldo in extrato.saldos:
        repo.saldos.inserir_saldo(conta.id, importacao.id, saldo.data, saldo.valor_centavos)

    enfileiradas = 0
    for inicio in range(0, len(para_fila), tamanho_lote):
        lote = para_fila[inicio : inicio + tamanho_lote]
        if fila.enfileirar_lote(lote) is not None:
            enfileiradas += len(lote)

    contadores = ContadoresImportacao(
        total=len(extrato.transacoes),
        novas=novas,
        duplicadas=duplicadas,
        possiveis_duplicatas=possiveis,
        classificadas_por_regra=por_regra,
        enfileiradas=enfileiradas,
    )
    importacao = repo.importacoes.atualizar_contadores(importacao.id, contadores)
    return ResumoImportacao.de_importacao(importacao, ja_importado=False)
