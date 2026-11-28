"""Leitor de extrato CSV guiado por `PerfilCsv` (RF-02).

Regras:

- Decodifica com o `encoding` do perfil (estrito; bytes invalidos -> erro). Um BOM
  UTF-8 inicial e aceito tambem com `encoding = "utf-8"`.
- Ignora `pular_linhas` linhas fisicas e linhas totalmente vazias.
- Valores via `dominio.dinheiro.parse_brl` (centavos `int`, sem float, sem
  arredondar); com `decimal = "."` o separador de milhar e removido antes.
- Coluna `valor` com sinal, OU colunas `debito`/`credito`: celula vazia conta como
  zero; o sinal escrito e ignorado (valor = |credito| - |debito|); as duas vazias
  ou as duas diferentes de zero na mesma linha -> erro.
- Coluna `saldo` (opcional, celulas vazias permitidas) -> um `SaldoLido`: o da
  data mais recente; no mesmo dia, o ultimo da linha do tempo (ultimo do arquivo
  se crescente, primeiro se o arquivo estiver em ordem decrescente).
- `ordem` = posicao (0-based) do lancamento no arquivo.
- QUALQUER linha invalida rejeita o arquivo inteiro com
  `ExtratoInvalido(motivo, linha=<linha fisica 1-based>, coluna=<nome no perfil>)`,
  sem o conteudo da celula na mensagem. Os erros sao levantados FORA dos blocos
  `except`: `__context__`/`__cause__` ficam vazios (a excecao original, com o
  conteudo, nao vai junto).
"""

import csv
import io
import unicodedata
from datetime import date, datetime

from assistente.adaptadores.leitores.perfil_csv import Coluna, PerfilCsv
from assistente.dominio.dinheiro import ValorInvalido, parse_brl
from assistente.portas.leitor_extrato import (
    ExtratoInvalido,
    ExtratoLido,
    SaldoLido,
    TransacaoLida,
)

__all__ = ["LeitorCsv"]

_BOM = "﻿"


def _chave(texto: str) -> str:
    return unicodedata.normalize("NFC", texto.strip().removeprefix(_BOM).strip()).casefold()


def _nome(coluna: Coluna) -> str:
    return coluna if isinstance(coluna, str) else f"#{coluna}"


class LeitorCsv:
    """Le CSV de conta corrente conforme o perfil informado."""

    def __init__(self, perfil: PerfilCsv):
        if not isinstance(perfil, PerfilCsv):
            raise TypeError("perfil deve ser PerfilCsv")
        self.perfil = perfil

    def ler(self, conteudo: bytes) -> ExtratoLido:
        if not isinstance(conteudo, bytes | bytearray):
            raise TypeError("conteudo deve ser bytes")
        texto = self._decodificar(bytes(conteudo))
        if not texto.strip():
            raise ExtratoInvalido("arquivo vazio")
        if (nulo := texto.find("\x00")) >= 0:
            raise ExtratoInvalido("arquivo binario (caractere nulo)", linha=_linha_de(texto, nulo))

        p = self.perfil
        buffer = io.StringIO(texto, newline="")
        for _ in range(p.pular_linhas):
            buffer.readline()
        leitor = csv.reader(buffer, delimiter=p.separador)

        indices: dict[str, int] | None = None
        if not p.tem_cabecalho:
            indices = {papel: int(col) - 1 for papel, col in p.colunas_usadas().items()}
        achou_conteudo = False
        transacoes: list[TransacaoLida] = []
        saldos: list[tuple[date, int]] = []
        malformado = False
        try:
            for registro in leitor:
                linha = p.pular_linhas + leitor.line_num
                if not any(celula.strip() for celula in registro):
                    continue
                achou_conteudo = True
                if indices is None:
                    indices = self._mapear_cabecalho(registro, linha)
                    continue
                transacao, saldo = self._linha(registro, linha, indices, len(transacoes))
                transacoes.append(transacao)
                if saldo is not None:
                    saldos.append((transacao.data, saldo))
        except csv.Error:
            malformado = True
        if malformado:  # fora do except: sem __context__ com o conteudo
            raise ExtratoInvalido("CSV malformado", linha=p.pular_linhas + leitor.line_num)
        if not achou_conteudo:
            raise ExtratoInvalido("arquivo vazio")

        return ExtratoLido(
            formato="csv",
            banco=None,
            numero_conta=None,
            transacoes=tuple(transacoes),
            saldos=_saldo_final(saldos, transacoes),
        )

    def _decodificar(self, conteudo: bytes) -> str:
        texto = None
        try:
            texto = conteudo.decode(self.perfil.encoding)
        except UnicodeDecodeError:
            pass  # o erro original carrega o arquivo inteiro em `.object`
        if texto is None:
            raise ExtratoInvalido("arquivo nao esta no encoding do perfil")
        return texto.removeprefix(_BOM) if self.perfil.encoding == "utf-8" else texto

    def _mapear_cabecalho(self, registro: list[str], linha: int) -> dict[str, int]:
        cabecalho = [_chave(c) for c in registro]
        indices: dict[str, int] = {}
        for papel, coluna in self.perfil.colunas_usadas().items():
            alvo = _chave(str(coluna))
            posicoes = [i for i, nome in enumerate(cabecalho) if nome == alvo]
            if not posicoes:
                raise ExtratoInvalido("coluna do perfil ausente no cabecalho", linha, _nome(coluna))
            if len(posicoes) > 1:
                raise ExtratoInvalido("coluna repetida no cabecalho", linha, _nome(coluna))
            indices[papel] = posicoes[0]
        return indices

    def _celula(self, registro: list[str], linha: int, indices: dict[str, int], papel: str) -> str:
        indice = indices[papel]
        if indice >= len(registro):
            coluna = self.perfil.colunas_usadas()[papel]
            raise ExtratoInvalido("linha com colunas faltando", linha, _nome(coluna))
        return registro[indice].strip()

    def _centavos(self, texto: str, linha: int, papel: str) -> int:
        coluna = _nome(self.perfil.colunas_usadas()[papel])
        p = self.perfil
        if p.decimal == ".":
            if p.milhar:
                texto = texto.replace(p.milhar, "")
            if "," in texto or texto.count(".") > 1:
                raise ExtratoInvalido("valor invalido", linha, coluna)
        centavos = None
        try:
            centavos = parse_brl(texto)
        except ValorInvalido:
            pass
        if centavos is None:
            raise ExtratoInvalido("valor invalido", linha, coluna)
        return centavos

    def _linha(
        self, registro: list[str], linha: int, indices: dict[str, int], ordem: int
    ) -> tuple[TransacaoLida, int | None]:
        p = self.perfil

        def celula(papel: str) -> str:
            return self._celula(registro, linha, indices, papel)

        bruta, data = celula("data"), None
        try:
            data = datetime.strptime(bruta, p.formato_data).date()
        except ValueError:
            pass  # a mensagem do strptime cita a celula
        if data is None:
            raise ExtratoInvalido("data invalida", linha, _nome(p.data))

        descricao = celula("descricao")
        if not descricao:
            raise ExtratoInvalido("descricao vazia", linha, _nome(p.descricao))

        if p.valor is not None:
            bruto = celula("valor")
            if not bruto:
                raise ExtratoInvalido("valor vazio", linha, _nome(p.valor))
            valor = self._centavos(bruto, linha, "valor")
        else:
            debito, credito = celula("debito"), celula("credito")
            if not debito and not credito:
                coluna = _nome(p.colunas_usadas()["debito"])
                raise ExtratoInvalido("linha sem debito nem credito", linha, coluna)
            cred = abs(self._centavos(credito, linha, "credito")) if credito else 0
            deb = abs(self._centavos(debito, linha, "debito")) if debito else 0
            if cred and deb:
                coluna = _nome(p.colunas_usadas()["credito"])
                raise ExtratoInvalido("linha com debito e credito ao mesmo tempo", linha, coluna)
            valor = cred - deb

        saldo = None
        if p.saldo is not None:
            bruto = celula("saldo")
            if bruto:
                saldo = self._centavos(bruto, linha, "saldo")

        transacao = TransacaoLida(
            data=data, descricao=descricao, valor_centavos=valor, fitid=None, ordem=ordem
        )
        return transacao, saldo


def _linha_de(texto: str, posicao: int) -> int:
    """Linha fisica (1-based) de `posicao`, com as mesmas quebras do leitor csv."""
    return len(io.StringIO(texto[:posicao] + "x", newline="").readlines())


def _saldo_final(
    saldos: list[tuple[date, int]], transacoes: list[TransacaoLida]
) -> tuple[SaldoLido, ...]:
    if not saldos:
        return ()
    mais_recente = max(d for d, _ in saldos)
    do_dia = [v for d, v in saldos if d == mais_recente]
    decrescente = transacoes[0].data > transacoes[-1].data
    valor = do_dia[0] if decrescente else do_dia[-1]
    return (SaldoLido(data=mais_recente, valor_centavos=valor),)
