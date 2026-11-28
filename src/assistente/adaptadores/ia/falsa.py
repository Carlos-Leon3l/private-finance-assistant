"""IA falsa e configuravel para testes (sem rede)."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ErroIA, ItemClassificacao, RespostaItem

__all__ = ["CATEGORIA_INVENTADA", "ClassificadorFalso", "ModoFalso", "Requisicao"]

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
