"""IA falsa e configuravel para testes (sem rede): classificador e redator do briefing."""

import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ErroIA, ItemClassificacao, RespostaItem

__all__ = [
    "CATEGORIA_INVENTADA",
    "NUMERO_INVENTADO",
    "ClassificadorFalso",
    "ModoFalso",
    "ModoRedator",
    "PedidoRedacao",
    "RedatorFalso",
    "Requisicao",
]

ModoFalso = Literal["acerta", "inventa", "json_invalido", "offline", "timeout", "parcial"]
_MODOS: frozenset[str] = frozenset(
    {"acerta", "inventa", "json_invalido", "offline", "timeout", "parcial"}
)

CATEGORIA_INVENTADA = "Categoria Inventada pela IA"


@dataclass(frozen=True, slots=True)
class Requisicao:
    itens: tuple[ItemClassificacao, ...]
    categorias_por_sinal: dict[Sinal, tuple[str, ...]] = field(default_factory=dict)


class ClassificadorFalso:
    """Comportamentos:

    - "acerta": categoria de `respostas` (por id ou, se ausente, por descricao); sem mapeamento,
      a primeira categoria permitida para o sinal.
    - "inventa": devolve uma categoria fora da lista permitida.
    - "json_invalido" / "offline" / "timeout": levanta `ErroIA` com o codigo correspondente
      ("offline" -> "rede").
    - "parcial": os `n_corretos` primeiros itens acertam e o resto inventa.

    `modo` pode ser trocado entre chamadas. `chamadas` conta as chamadas a `classificar` e
    `ultima_requisicao` guarda a ultima entrada recebida.
    """

    def __init__(
        self,
        modo: ModoFalso = "acerta",
        respostas: Mapping[int | str, str] | None = None,
        confianca: float = 0.9,
        n_corretos: int = 0,
    ) -> None:
        self.modo = modo
        self.respostas = dict(respostas or {})
        self.confianca = confianca
        self.n_corretos = n_corretos
        self.chamadas = 0
        self.ultima_requisicao: Requisicao | None = None

    @property
    def modo(self) -> ModoFalso:
        return self._modo

    @modo.setter
    def modo(self, valor: ModoFalso) -> None:
        if valor not in _MODOS:
            raise ValueError(f"modo desconhecido: {valor}")
        self._modo = valor

    def esta_online(self) -> bool:
        return self._modo != "offline"

    def classificar(
        self,
        itens: Sequence[ItemClassificacao],
        categorias_por_sinal: Mapping[Sinal, Sequence[str]],
    ) -> list[RespostaItem]:
        self.chamadas += 1
        self.ultima_requisicao = Requisicao(
            itens=tuple(itens),
            categorias_por_sinal={s: tuple(c) for s, c in categorias_por_sinal.items()},
        )
        if self._modo == "json_invalido":
            raise ErroIA("json_invalido")
        if self._modo == "offline":
            raise ErroIA("rede")
        if self._modo == "timeout":
            raise ErroIA("timeout")
        respostas = []
        for posicao, item in enumerate(itens):
            acerta = self._modo == "acerta" or (
                self._modo == "parcial" and posicao < self.n_corretos
            )
            categoria = (
                self._categoria_certa(item, categorias_por_sinal) if acerta else CATEGORIA_INVENTADA
            )
            respostas.append(
                RespostaItem(id=item.id, categoria=categoria, confianca=self.confianca)
            )
        return respostas

    def _categoria_certa(
        self, item: ItemClassificacao, categorias_por_sinal: Mapping[Sinal, Sequence[str]]
    ) -> str:
        if item.id in self.respostas:
            return self.respostas[item.id]
        if item.descricao in self.respostas:
            return self.respostas[item.descricao]
        permitidas = categorias_por_sinal.get(item.sinal, ())
        return permitidas[0] if permitidas else CATEGORIA_INVENTADA


ModoRedator = Literal["acerta", "inventa", "json_invalido", "offline", "timeout"]
_MODOS_REDATOR: frozenset[str] = frozenset(
    {"acerta", "inventa", "json_invalido", "offline", "timeout"}
)

# Numero que nunca aparece nos fatos dos testes (a IA "inventa").
NUMERO_INVENTADO = "987,65"


@dataclass(frozen=True, slots=True)
class PedidoRedacao:
    sistema: str
    fatos: str
    max_tokens: int


class RedatorFalso:
    """Redator do briefing para testes (sem rede).

    - "acerta": `{"frases": [...]}` copiando a primeira linha de fatos (numeros literais);
      ou `resposta`, se informada;
    - "inventa": uma frase com `NUMERO_INVENTADO`, que nao esta nos fatos;
    - "json_invalido": texto que nao e JSON;
    - "offline": `esta_online()` False e `redigir` levanta `ErroIA("rede")`;
    - "timeout": online, mas `redigir` levanta `ErroIA("timeout")`.

    `chamadas` conta as chamadas a `redigir`; `ultimo_pedido` guarda a ultima entrada.
    """

    def __init__(self, modo: ModoRedator = "acerta", resposta: str | None = None) -> None:
        if modo not in _MODOS_REDATOR:
            raise ValueError(f"modo desconhecido: {modo}")
        self.modo = modo
        self.resposta = resposta
        self.chamadas = 0
        self.ultimo_pedido: PedidoRedacao | None = None

    def esta_online(self) -> bool:
        return self.modo != "offline"

    def redigir(self, sistema: str, fatos: str, max_tokens: int) -> str:
        self.chamadas += 1
        self.ultimo_pedido = PedidoRedacao(sistema, fatos, max_tokens)
        if self.modo == "offline":
            raise ErroIA("rede")
        if self.modo == "timeout":
            raise ErroIA("timeout")
        if self.modo == "json_invalido":
            return "Hoje o mercado andou de lado."
        if self.modo == "inventa":
            return json.dumps({"frases": [f"O Ibovespa subiu {NUMERO_INVENTADO}% hoje."]})
        if self.resposta is not None:
            return self.resposta
        linhas = [linha.lstrip("- ").strip() for linha in fatos.splitlines()]
        frases = [linha for linha in linhas if linha][:2]
        return json.dumps({"frases": frases}, ensure_ascii=False)
