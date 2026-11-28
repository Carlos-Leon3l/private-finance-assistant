"""Dinheiro em centavos inteiros (RNF-02): parse com Decimal, sem arredondar, sem float.

Regras de `parse_brl` (espacos, inclusive NBSP, sao ignorados; `R$` e um sinal
`+`/`-` sao opcionais, antes ou depois do `R$`):

1. Com virgula: a virgula e o separador decimal; pontos so podem aparecer como
   separador de milhar em grupos de 3 digitos (`1.234.567,89`). Ex.: `1.234,56`,
   `1234,56`, `-0,01`.
2. Sem virgula e com um unico ponto seguido de 1 ou 2 digitos: o ponto e o
   separador decimal (`1234.56`, `0.5`). Nao ha ambiguidade porque um grupo de
   milhar sempre tem 3 digitos.
3. Sem virgula e com pontos em grupos de 3 digitos, desde que haja 2 ou mais
   pontos (`1.234.567`): pontos sao separadores de milhar (valor inteiro).
4. Somente digitos: valor inteiro em reais (`1234`).

Qualquer outra forma e rejeitada. Em especial, `1.234` (um unico ponto com 3
digitos) e ambiguo (mil duzentos e trinta e quatro ou 1,234) e gera
`ValorInvalido`. Mais de 2 casas decimais (`1.234,565`) gera `ValorInvalido`:
nunca arredondamos.

As mensagens de erro nunca incluem o valor recebido (privacidade).
"""

import re
from decimal import Decimal

__all__ = ["ValorInvalido", "formatar_brl", "parse_brl"]


class ValorInvalido(ValueError):
    """Texto que nao representa um valor em reais valido (com no maximo 2 casas)."""


_ESPACOS = re.compile(r"\s+")
_ENVELOPE = re.compile(r"^(?P<s1>[+-]?)(?P<rs>R\$)?(?P<s2>[+-]?)(?P<num>.+)$", re.IGNORECASE)
_COM_VIRGULA = re.compile(r"^(?P<int>\d{1,3}(?:\.\d{3})+|\d+),(?P<frac>\d+)$", re.ASCII)
_PONTO_DECIMAL = re.compile(r"^(?P<int>\d+)\.(?P<frac>\d{1,2})$", re.ASCII)
_MILHAR_SEM_DECIMAL = re.compile(r"^\d{1,3}(?:\.\d{3}){2,}$", re.ASCII)
_SO_DIGITOS = re.compile(r"^\d+$", re.ASCII)


def _partes(numero: str) -> tuple[str, str]:
    """Separa `numero` (sem sinal) em parte inteira (so digitos) e fracao."""
    if m := _COM_VIRGULA.match(numero):
        frac = m["frac"]
        if len(frac) > 2:
            raise ValorInvalido("valor com mais de 2 casas decimais")
        return m["int"].replace(".", ""), frac
    if m := _PONTO_DECIMAL.match(numero):
        return m["int"], m["frac"]
    if _MILHAR_SEM_DECIMAL.match(numero):
        return numero.replace(".", ""), ""
    if _SO_DIGITOS.match(numero):
        return numero, ""
    raise ValorInvalido("formato de valor nao reconhecido ou ambiguo")


def parse_brl(texto: str) -> int:
    """Converte um valor em reais (texto) para centavos inteiros, sem arredondar."""
    if not isinstance(texto, str):
        raise TypeError("parse_brl espera str")
    compacto = _ESPACOS.sub("", texto)
    envelope = _ENVELOPE.match(compacto)
    if envelope is None:
        raise ValorInvalido("valor vazio")
    if envelope["s1"] and envelope["s2"]:
        raise ValorInvalido("sinal duplicado")
    negativo = (envelope["s1"] or envelope["s2"]) == "-"

    inteiro, frac = _partes(envelope["num"])
    valor = Decimal(f"{inteiro}.{frac or '0'}") * 100
    if valor != valor.to_integral_value():  # defesa extra: nunca arredondar
        raise ValorInvalido("valor com mais de 2 casas decimais")
    centavos = int(valor)
    return -centavos if negativo else centavos


def formatar_brl(centavos: int) -> str:
    """Formata centavos como `R$ 1.234,56` (negativos como `-R$ 0,01`)."""
    if not isinstance(centavos, int) or isinstance(centavos, bool):
        raise TypeError("formatar_brl espera int (centavos)")
    sinal = "-" if centavos < 0 else ""
    reais, cents = divmod(abs(centavos), 100)
    inteiro = f"{reais:,}".replace(",", ".")
    return f"{sinal}R$ {inteiro},{cents:02d}"
