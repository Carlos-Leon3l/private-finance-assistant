"""Classificacao por IA local em lotes via fila (RF-05.2..RF-05.5, RF-07, RNF-01, RNF-04).

Escopo (Fase 3a, RF-10): cada tarefa e processada com o repositorio do DONO dela
(`Tarefa.usuario_id`): as transacoes, as categorias permitidas e a gravacao sao so dele.

Privacidade (RNF-01): os logs trazem so ids, contagens, codigos e duracoes; nunca
descricoes, valores nem nomes de categoria vindos da IA.
"""

import logging
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass

from assistente.dominio.categoria import categoria_compativel
from assistente.dominio.normalizacao import normalizar_para_hash_v1
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.fila import (
    TAMANHO_MAXIMO_LOTE,
    TIPO_CLASSIFICACAO,
    Fila,
    Tarefa,
    TarefaObsoleta,
)
from assistente.portas.ia import ClassificadorIA, ErroIA, ItemClassificacao, RespostaItem
from assistente.portas.repositorio import TransacaoRegistro, UnidadeDeTrabalho

__all__ = [
    "CODIGOS_JSON_INVALIDO",
    "CODIGO_SEM_DONO",
    "CODIGO_TIPO_DESCONHECIDO",
    "CONFIANCA_MINIMA",
    "ProcessadorTarefa",
    "ResultadoLote",
    "enfileirar_em_lotes",
    "processar_proxima_tarefa",
    "reprocessar",
]

_log = logging.getLogger(__name__)

CONFIANCA_MINIMA = 0.6
CODIGO_TIPO_DESCONHECIDO = "tipo_desconhecido"
CODIGO_SEM_DONO = "sem_dono"
# Resposta sem JSON utilizavel: 1 nova tentativa e depois revisao (RF-05.5).
CODIGOS_JSON_INVALIDO = frozenset({"json_invalido", "resposta_vazia"})

Cronometro = Callable[[], float]
ProcessadorTarefa = Callable[[Tarefa], bool]


@dataclass(frozen=True, slots=True)
class ResultadoLote:
    classificadas: int = 0
    revisao: int = 0
    ignoradas: int = 0  # origem aplicada no meio-tempo (regra/usuario) ou transacao removida


def _chave(nome: str) -> str:
    """Mesma normalizacao de `categorias.nome_normalizado` (sem acentos/maiusculas)."""
    return normalizar_para_hash_v1(" ".join(nome.split()))


def _permitidas(
    repo: UnidadeDeTrabalho,
) -> tuple[dict[Sinal, list[str]], dict[Sinal, dict[str, int]]]:
    """Categorias ATIVAS compativeis por sinal: nomes (prompt) e chave normalizada -> id."""
    ativas = [c for c in repo.categorias.listar() if c.ativa and c.id is not None]
    nomes: dict[Sinal, list[str]] = {}
    por_chave: dict[Sinal, dict[str, int]] = {}
    for sinal in Sinal:
        compativeis = [c for c in ativas if categoria_compativel(c, sinal)]
        nomes[sinal] = [c.nome for c in compativeis]
        por_chave[sinal] = {_chave(c.nome): c.id for c in compativeis}
    return nomes, por_chave


def _gravar(
    repo: UnidadeDeTrabalho,
    transacoes: Sequence[TransacaoRegistro],
    respostas: Iterable[RespostaItem],
    por_chave: Mapping[Sinal, Mapping[str, int]],
) -> ResultadoLote:
    """Valida item a item e grava condicionalmente (so `origem_categoria IS NULL`)."""
    por_id: dict[int, RespostaItem] = {}
    for r in respostas:
        por_id.setdefault(r.id, r)  # ids repetidos: vale a primeira resposta

    classificadas = revisao = ignoradas = 0
    for t in transacoes:
        resposta = por_id.get(t.id)
        categoria_id = (
            por_chave[t.sinal].get(_chave(resposta.categoria)) if resposta is not None else None
        )
        if categoria_id is None:
            # Sem resposta ou categoria fora da lista permitida: nada e inventado.
            gravou = repo.transacoes.atualizar_categoria_condicional(
                t.id, None, None, Estado.PENDENTE_REVISAO
            )
            novo_estado = "revisao"
        elif resposta.confianca < CONFIANCA_MINIMA:
            gravou = repo.transacoes.atualizar_categoria_condicional(
                t.id,
                None,
                None,
                Estado.PENDENTE_REVISAO,
                confianca=resposta.confianca,
                sugestao_categoria_id=categoria_id,
            )
            novo_estado = "revisao"
        else:
            gravou = repo.transacoes.atualizar_categoria_condicional(
                t.id,
                categoria_id,
                Origem.IA,
                Estado.CLASSIFICADA,
                confianca=resposta.confianca,
            )
            novo_estado = "classificada"
        if not gravou:
            ignoradas += 1
        elif novo_estado == "classificada":
            classificadas += 1
        else:
            revisao += 1
    return ResultadoLote(classificadas, revisao, ignoradas)


def _codigo_excecao(erro: BaseException) -> str:
    return f"excecao:{type(erro).__name__.lower()}"


def _registrar_erro(fila: Fila, tarefa: Tarefa, erro: Exception) -> None:
    if isinstance(erro, ErroIA) and erro.codigo in CODIGOS_JSON_INVALIDO:
        status = fila.registrar_json_invalido(tarefa)
        codigo = erro.codigo
    else:
        codigo = erro.codigo if isinstance(erro, ErroIA) else _codigo_excecao(erro)
        status = fila.registrar_falha(tarefa, codigo)
    _log.warning(
        "classificacao: falha tarefa=%d tentativa=%d codigo=%s status=%s",
        tarefa.id,
        tarefa.tentativas,
        codigo,
        status.value,
    )


def _falhar_definitivo(fila: Fila, tarefa: Tarefa, codigo: str) -> None:
    """Tipo sem processador ou classificacao sem dono: falha definitiva (nunca conclui em
    silencio). Nunca propaga."""
    try:
        fila.registrar_falha(tarefa, codigo, definitiva=True)
        _log.warning("worker: tarefa=%d codigo=%s status=falhou", tarefa.id, codigo)
    except TarefaObsoleta:
        _log.warning("worker: tarefa=%d obsoleta; falha descartada", tarefa.id)
    except Exception as erro:
        _log.error(
            "worker: tarefa=%d falha ao registrar erro codigo=%s", tarefa.id, _codigo_excecao(erro)
        )


def _tratar_falha(fila: Fila, tarefa: Tarefa, erro: Exception) -> None:
    """Agenda a nova tentativa; se nem isso der certo, so registra o codigo (a tarefa sera
    devolvida por `recuperar_presas`). Nunca propaga: o laco do worker segue."""
    try:
        _registrar_erro(fila, tarefa, erro)
    except TarefaObsoleta:
        _log.warning("classificacao: tarefa=%d obsoleta; falha descartada", tarefa.id)
    except Exception as erro_registro:
        _log.error(
            "classificacao: tarefa=%d falha ao registrar erro codigo=%s original=%s",
            tarefa.id,
            _codigo_excecao(erro_registro),
            erro.codigo if isinstance(erro, ErroIA) else _codigo_excecao(erro),
        )


def processar_proxima_tarefa(
    repo: UnidadeDeTrabalho,
    fila: Fila,
    ia: ClassificadorIA,
    cronometro: Cronometro = time.perf_counter,
    *,
    ao_falhar: Callable[[], None] | None = None,
    processadores: Mapping[str, ProcessadorTarefa] | None = None,
) -> bool:
    """Reivindica e processa UMA tarefa. Devolve False se nao havia tarefa disponivel.

    `fila` deve compartilhar a conexao de `repo` (normalmente `repo.fila`): a gravacao dos
    itens e a conclusao da tarefa acontecem na mesma transacao. A reivindicacao e global;
    a classificacao usa `repo.com_usuario(tarefa.usuario_id)` (escopo do dono da tarefa).

    `processadores` despacha por `tarefa.tipo` (ex.: `coletar_mercado`): o processador
    recebe a tarefa ja reivindicada, conclui ou registra a falha dela e devolve False se
    falhou de forma transitoria (aciona `ao_falhar`). So `classificar` segue o caminho de
    classificacao; outro tipo sem processador falha de vez com `tipo_desconhecido`.
    """
    tarefa = fila.reivindicar()
    if tarefa is None:
        return False
    processador = (processadores or {}).get(tarefa.tipo)
    if processador is not None:
        if not processador(tarefa) and ao_falhar is not None:
            ao_falhar()
        return True
    if tarefa.tipo != TIPO_CLASSIFICACAO:
        _falhar_definitivo(fila, tarefa, CODIGO_TIPO_DESCONHECIDO)
        return True
    if tarefa.usuario_id is None:  # a 0007 deu dono a todas; so por bug ou edicao manual
        _falhar_definitivo(fila, tarefa, CODIGO_SEM_DONO)
        return True
    repo = repo.com_usuario(tarefa.usuario_id)
    inicio = cronometro()
    try:
        transacoes = repo.transacoes.por_ids(tarefa.itens)
        nomes, _ = _permitidas(repo)
        itens = [
            ItemClassificacao(id=t.id, descricao=t.descricao, sinal=t.sinal) for t in transacoes
        ]
        respostas = ia.classificar(itens, nomes) if itens else []
        with repo.transacao():
            # Revalida dentro da transacao: categoria desativada ou excluida durante a
            # chamada a IA (ate 60 s) vira pendente_revisao em vez de gravar inativa/FK.
            _, por_chave_atual = _permitidas(repo)
            resultado = _gravar(repo, transacoes, respostas, por_chave_atual)
            fila.concluir(tarefa)  # TarefaObsoleta aqui desfaz as gravacoes do lote
    except TarefaObsoleta:
        _log.warning("classificacao: tarefa=%d obsoleta; resultado descartado", tarefa.id)
        return True
    except Exception as erro:  # IA, banco ou bug: toda falha vira codigo sanitizado
        _tratar_falha(fila, tarefa, erro)
        if ao_falhar is not None and not (
            isinstance(erro, ErroIA) and erro.codigo in CODIGOS_JSON_INVALIDO
        ):
            ao_falhar()
        return True
    _log.info(
        "classificacao: tarefa=%d itens=%d classificadas=%d revisao=%d ignoradas=%d duracao_ms=%d",
        tarefa.id,
        len(transacoes),
        resultado.classificadas,
        resultado.revisao,
        resultado.ignoradas,
        int((cronometro() - inicio) * 1000),
    )
    return True


def enfileirar_em_lotes(fila: Fila, ids: Iterable[int], tamanho: int = TAMANHO_MAXIMO_LOTE) -> int:
    """Enfileira `ids` em tarefas de ate `tamanho` itens; devolve quantos itens entraram.

    Ids ja em tarefa ativa ou com origem de categoria sao ignorados pela fila.
    """
    if (
        not isinstance(tamanho, int)
        or isinstance(tamanho, bool)
        or not 1 <= tamanho <= TAMANHO_MAXIMO_LOTE
    ):
        raise ValueError(f"tamanho deve estar entre 1 e {TAMANHO_MAXIMO_LOTE}")
    lista = list(dict.fromkeys(ids))
    enfileirados = tarefas = 0
    for inicio in range(0, len(lista), tamanho):
        tarefa_id = fila.enfileirar_lote(lista[inicio : inicio + tamanho])
        if tarefa_id is None:
            continue
        tarefa = fila.obter_tarefa(tarefa_id)
        enfileirados += len(tarefa.itens) if tarefa is not None else 0
        tarefas += 1
    _log.info("classificacao: enfileirados=%d tarefas=%d", enfileirados, tarefas)
    return enfileirados


def reprocessar(
    repo: UnidadeDeTrabalho,
    fila: Fila,
    incluir_revisao: bool = False,
    *,
    tamanho_lote: int = TAMANHO_MAXIMO_LOTE,
) -> int:
    """RF-07: enfileira `sem_categoria` (e `pendente_revisao`, se pedido) fora de tarefas
    `pendente`/`processando`, em lotes de `tamanho_lote`, limpando falhas ja resolvidas."""
    estados = [Estado.SEM_CATEGORIA]
    if incluir_revisao:
        estados.append(Estado.PENDENTE_REVISAO)
    with repo.transacao():
        ativos = fila.ids_em_tarefas_ativas()
        ids = [i for i in repo.transacoes.ids_por_estado(estados) if i not in ativos]
        enfileirados = enfileirar_em_lotes(fila, ids, tamanho=tamanho_lote)
        fila.limpar_falhas_resolvidas()
    return enfileirados
