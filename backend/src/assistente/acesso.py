"""Comando local de acesso: `python -m assistente.acesso redefinir-admin [--login LOGIN]`.

Para quando o admin esquece a senha (spec, secao 7). So roda no proprio PC: recusa se
`ASSISTENTE_HOST` nao for de loopback (a API exposta na rede nao combina com um comando
de recuperacao). Nao abre conexao de rede: le o banco local direto.

Gera um codigo de redefinicao (30 min, revoga os anteriores) para um admin ATIVO e o
imprime SO no terminal (stdout). Use o codigo na tela "Redefinir senha" do app
(`/redefinir`). Nada e registrado em log: nem o login, nem o codigo. Sem `--login`, so
funciona quando ha exatamente um admin ativo.

Codigos de saida: 0 ok; 2 uso invalido ou host nao local; 3 admin nao encontrado.
"""

import argparse
import sys
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime
from typing import TextIO

from assistente.adaptadores.seguranca.codigos import GeradorCodigosSeguros
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.conexao import agora_utc, aplicar_migracoes, conectar
from assistente.aplicacao.acesso import (
    VALIDADE_REDEFINICAO,
    AdminNaoEncontrado,
    redefinir_admin_local,
)
from assistente.config import carregar_config
from assistente.portas.senhas import GeradorCodigos

__all__ = ["HOSTS_LOCAIS", "main"]

HOSTS_LOCAIS = frozenset({"127.0.0.1", "localhost", "::1", "[::1]"})
SAIDA_OK = 0
SAIDA_USO = 2
SAIDA_SEM_ADMIN = 3


def _argumentos(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m assistente.acesso",
        description="Comandos locais de acesso (so no proprio PC).",
    )
    comandos = parser.add_subparsers(dest="comando", required=True)
    redefinir = comandos.add_parser(
        "redefinir-admin",
        help="gera um codigo de redefinicao de senha para um admin ativo",
    )
    redefinir.add_argument("--login", help="login do admin (obrigatorio se houver mais de um)")
    return parser.parse_args(argv)


def main(
    argv: Sequence[str] | None = None,
    *,
    env: Mapping[str, str] | None = None,
    saida: TextIO | None = None,
    erro: TextIO | None = None,
    relogio: Callable[[], datetime] = agora_utc,
    gerador: GeradorCodigos | None = None,
) -> int:
    saida = saida or sys.stdout
    erro = erro or sys.stderr
    args = _argumentos(argv)
    config = carregar_config(env) if env is not None else carregar_config()
    if config.host.strip().lower() not in HOSTS_LOCAIS:
        print(
            "recusado: este comando so roda com ASSISTENTE_HOST local (127.0.0.1)",
            file=erro,
        )
        return SAIDA_USO
    conn = conectar(config.db_path)
    try:
        aplicar_migracoes(conn, relogio)
        acesso = AcessoSqlite(conn, relogio)
        try:
            alvo, gerado = redefinir_admin_local(
                acesso, gerador or GeradorCodigosSeguros(), login=args.login, agora=relogio()
            )
        except AdminNaoEncontrado:
            print(
                "nenhum admin ativo correspondente; informe --login de um admin ativo",
                file=erro,
            )
            return SAIDA_SEM_ADMIN
    finally:
        conn.close()
    minutos = int(VALIDADE_REDEFINICAO.total_seconds() // 60)
    print(f"Codigo de redefinicao para '{alvo.login}' (vale {minutos} min):", file=saida)
    print(gerado.codigo, file=saida)
    print("Abra o app no proprio PC, va em 'Redefinir senha' e use o codigo.", file=saida)
    return SAIDA_OK


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
