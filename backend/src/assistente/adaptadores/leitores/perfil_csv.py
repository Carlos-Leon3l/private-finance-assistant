"""Perfil TOML que descreve o layout de um CSV de banco (RF-02).

Chaves (todas no nivel raiz, exceto `[colunas]`):

- `separador` (str de 1 caractere, padrao `";"`);
- `encoding` (`"utf-8"`, `"utf-8-sig"` ou `"latin-1"`, padrao `"utf-8"`);
- `formato_data` (strptime so com `%d`, `%m`, `%Y`/`%y`; padrao `"%d/%m/%Y"`);
- `decimal` (`","` ou `"."`, padrao `","`) e `milhar` (`"."`, `","`, `" "` ou `""`,
  padrao `"."`, diferente de `decimal`);
- `pular_linhas` (int >= 0, padrao 0): linhas ignoradas antes do cabecalho/dados;
- `tem_cabecalho` (bool, padrao true);
- `[colunas]`: `data`, `descricao` e `valor` **ou** `debito` + `credito`; `saldo`
  opcional. Com cabecalho, cada coluna e o NOME no cabecalho (str); sem cabecalho,
  e o NUMERO da coluna (int, 1-based).

Chaves desconhecidas ou com tipo errado -> `PerfilInvalido`. O nome do perfil so
aceita letras, digitos, `_` e `-` (sem separadores de caminho nem `..`).
"""

import re
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

__all__ = ["PerfilCsv", "PerfilInvalido", "PerfilNaoEncontrado", "carregar_perfil"]

ENCODINGS = ("utf-8", "utf-8-sig", "latin-1")
_NOME_PERFIL = re.compile(r"[A-Za-z0-9_-]{1,64}", re.ASCII)
_DIRETIVA = re.compile(r"%(.)", re.DOTALL)
_DIRETIVAS_DATA = frozenset("dmYy")
_CHAVES = frozenset(
    {
        "separador",
        "encoding",
        "formato_data",
        "decimal",
        "milhar",
        "pular_linhas",
        "tem_cabecalho",
        "colunas",
    }
)
_CHAVES_COLUNAS = frozenset({"data", "descricao", "valor", "debito", "credito", "saldo"})

Coluna = str | int


class PerfilInvalido(ValueError):
    """Perfil ausente, ilegivel ou com chaves/valores invalidos."""


class PerfilNaoEncontrado(PerfilInvalido):
    """Nao existe `<pasta>/<nome>.toml`."""


@dataclass(frozen=True, slots=True)
class PerfilCsv:
    data: Coluna
    descricao: Coluna
    valor: Coluna | None = None
    debito: Coluna | None = None
    credito: Coluna | None = None
    saldo: Coluna | None = None
    separador: str = ";"
    encoding: str = "utf-8"
    formato_data: str = "%d/%m/%Y"
    decimal: str = ","
    milhar: str = "."
    pular_linhas: int = 0
    tem_cabecalho: bool = True

    def __post_init__(self) -> None:
        if not isinstance(self.separador, str) or len(self.separador) != 1:
            raise PerfilInvalido("separador deve ter exatamente 1 caractere")
        if self.separador in '\r\n"':
            raise PerfilInvalido("separador invalido")
        if self.encoding not in ENCODINGS:
            raise PerfilInvalido(f"encoding deve ser um de {', '.join(ENCODINGS)}")
        _validar_formato_data(self.formato_data)
        if self.decimal not in (",", "."):
            raise PerfilInvalido("decimal deve ser ',' ou '.'")
        if self.milhar not in (".", ",", " ", "") or self.milhar == self.decimal:
            raise PerfilInvalido("milhar deve ser '.', ',', ' ' ou '' e diferente de decimal")
        if (
            not isinstance(self.pular_linhas, int)
            or isinstance(self.pular_linhas, bool)
            or self.pular_linhas < 0
        ):
            raise PerfilInvalido("pular_linhas deve ser inteiro >= 0")
        if not isinstance(self.tem_cabecalho, bool):
            raise PerfilInvalido("tem_cabecalho deve ser true ou false")
        self._validar_colunas()

    def _validar_colunas(self) -> None:
        tem_valor = self.valor is not None
        tem_deb_cred = self.debito is not None or self.credito is not None
        if tem_valor == tem_deb_cred:
            raise PerfilInvalido("colunas: use 'valor' OU 'debito' + 'credito'")
        if tem_deb_cred and (self.debito is None or self.credito is None):
            raise PerfilInvalido("colunas: 'debito' e 'credito' devem vir juntas")
        usadas = list(self.colunas_usadas().values())
        for coluna in usadas:
            if self.tem_cabecalho:
                if not isinstance(coluna, str) or not coluna.strip():
                    raise PerfilInvalido("com cabecalho, cada coluna deve ser um nome (texto)")
            elif not isinstance(coluna, int) or isinstance(coluna, bool) or coluna < 1:
                raise PerfilInvalido("sem cabecalho, cada coluna deve ser um numero >= 1")
        chaves = [c.strip().casefold() if isinstance(c, str) else c for c in usadas]
        if len(set(chaves)) != len(chaves):
            raise PerfilInvalido("colunas repetidas no perfil")

    def colunas_usadas(self) -> dict[str, Coluna]:
        """Mapa papel -> coluna (so as configuradas), na ordem data, descricao, valor..."""
        papeis = ("data", "descricao", "valor", "debito", "credito", "saldo")
        return {p: c for p in papeis if (c := getattr(self, p)) is not None}


def _validar_formato_data(formato: Any) -> None:
    if not isinstance(formato, str) or not formato:
        raise PerfilInvalido("formato_data deve ser texto")
    diretivas = _DIRETIVA.findall(formato)
    if not set(diretivas) <= _DIRETIVAS_DATA or formato.count("%") != len(diretivas):
        raise PerfilInvalido("formato_data so aceita %d, %m, %Y e %y")
    if not {"d", "m"} <= set(diretivas) or not {"Y", "y"} & set(diretivas):
        raise PerfilInvalido("formato_data precisa de dia, mes e ano")


def perfil_de_dict(dados: dict[str, Any]) -> PerfilCsv:
    """Monta e valida um `PerfilCsv` a partir do TOML ja lido."""
    desconhecidas = set(dados) - _CHAVES
    if desconhecidas:
        raise PerfilInvalido(f"chaves desconhecidas no perfil: {', '.join(sorted(desconhecidas))}")
    colunas = dados.get("colunas")
    if not isinstance(colunas, dict):
        raise PerfilInvalido("perfil sem a tabela [colunas]")
    desconhecidas = set(colunas) - _CHAVES_COLUNAS
    if desconhecidas:
        raise PerfilInvalido(f"colunas desconhecidas: {', '.join(sorted(desconhecidas))}")
    for papel in ("data", "descricao"):
        if papel not in colunas:
            raise PerfilInvalido(f"colunas: '{papel}' e obrigatoria")
    gerais = {k: v for k, v in dados.items() if k != "colunas"}
    return PerfilCsv(**colunas, **gerais)


def listar_perfis(pasta: Path) -> list[str]:
    """Nomes (sem `.toml`) dos perfis em `pasta`, ordenados. Nunca le o conteudo.

    Ignora ocultos (`.` ou `_` no inicio), nomes que `carregar_perfil` recusaria,
    subpastas e links simbolicos. Pasta inexistente ou ilegivel -> lista vazia.
    """
    try:
        entradas = list(Path(pasta).iterdir())
    except OSError:
        return []
    nomes = []
    for entrada in entradas:
        if not entrada.name.endswith(".toml"):
            continue
        nome = entrada.name[: -len(".toml")]
        if nome[:1] in (".", "_") or not _NOME_PERFIL.fullmatch(nome):
            continue
        try:
            if entrada.is_symlink() or not entrada.is_file():
                continue
        except OSError:
            continue
        nomes.append(nome)
    return sorted(nomes)


def carregar_perfil(nome: str, pasta: Path) -> PerfilCsv:
    """Le `<pasta>/<nome>.toml`. Rejeita nomes que poderiam sair da pasta."""
    if not isinstance(nome, str) or not _NOME_PERFIL.fullmatch(nome):
        raise PerfilInvalido("nome de perfil invalido (use letras, digitos, '_' ou '-')")
    base = Path(pasta).resolve()
    caminho = (base / f"{nome}.toml").resolve()
    if caminho.parent != base:  # defesa extra (ex.: link simbolico)
        raise PerfilInvalido("nome de perfil invalido")
    if not caminho.is_file():
        raise PerfilNaoEncontrado("perfil nao encontrado")
    # Erros levantados fora dos `except`: sem __context__ com trechos do arquivo.
    dados = None
    try:
        dados = tomllib.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError):
        pass
    if dados is None:
        raise PerfilInvalido("perfil ilegivel (TOML invalido)")
    perfil = None
    try:
        perfil = perfil_de_dict(dados)
    except TypeError:
        pass
    if perfil is None:
        raise PerfilInvalido("perfil com chaves invalidas")
    return perfil
