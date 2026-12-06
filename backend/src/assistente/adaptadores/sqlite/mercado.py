"""Repositorio de mercado no SQLite (implementa `assistente.portas.mercado.RepositorioMercado`).

Fase 3a (0007, RF-11): `ativos_acompanhados.usuario_id` NULO e a lista da casa; preenchido
e a lista pessoal daquele usuario. O repositorio tem o escopo de UM usuario: le e grava a
casa e a lista pessoal dele, nunca a de outro (todo SQL de ativos filtra
`usuario_id IS NULL` e/ou `usuario_id = :u`). Excecoes de proposito, sem dono:
- `marcar_situacao_ativo`: a coleta e unica e a situacao vale para todas as linhas do codigo;
- `ativos_para_coleta` e a contagem de codigos distintos: juntam a casa e as listas pessoais
  de usuarios `ativo`, mas so devolvem codigos (nunca o dono).
Quem pode escrever na casa (so o admin) e decidido na API.
"""

import json
import sqlite3
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta

from assistente.adaptadores.sqlite.conexao import Sessao, formatar_instante, ler_instante
from assistente.dominio.mercado import (
    LIMITE_ATIVOS,
    RETENCAO_COTACOES_ANOS,
    RETENCAO_NOTICIAS_DIAS,
    LinkInvalido,
    OrigemBriefing,
    Ponto,
    SituacaoAtivo,
    TickerInvalido,
    TipoAtivo,
    anos_antes,
    normalizar_link,
    validar_ticker,
)
from assistente.portas.fila import sanitizar_codigo_erro
from assistente.portas.mercado import (
    LIMITE_CODIGOS_COLETA,
    LIMITE_PESSOAL,
    AtivoAcompanhado,
    AtivoDuplicado,
    Briefing,
    Coleta,
    EscopoAtivo,
    FonteDuplicada,
    FonteNoticia,
    JaNaCasa,
    LimiteAtivos,
    LimiteColeta,
    LimiteListaPessoal,
    MercadoInvalido,
    Noticia,
    NovaNoticia,
)
from assistente.portas.repositorio import NaoEncontrado, ViolacaoIntegridade

__all__ = ["MercadoSqlite"]

TAMANHO_MAXIMO_NOME = 80
TAMANHO_MAXIMO_TITULO = 300
TAMANHO_MAXIMO_TEXTO_BRIEFING = 4000
MAX_NOTICIAS = 100
_UNICIDADE = ("SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_PRIMARYKEY")
_COLUNAS_ATIVO = "id, usuario_id, codigo, nome, tipo, ordem, ativo, situacao"
# Linhas que entram na coleta unica: a casa e as listas pessoais de usuarios `ativo`.
_DA_COLETA = (
    "(usuario_id IS NULL OR usuario_id IN (SELECT id FROM usuarios WHERE estado = 'ativo'))"
)


def _unicidade(erro: sqlite3.IntegrityError) -> bool:
    return getattr(erro, "sqlite_errorname", "") in _UNICIDADE


def _nome(nome: object) -> str:
    if not isinstance(nome, str) or not (1 <= len(nome.strip()) <= TAMANHO_MAXIMO_NOME):
        raise MercadoInvalido(f"nome deve ter de 1 a {TAMANHO_MAXIMO_NOME} caracteres")
    return nome.strip()


def _ticker(codigo: object) -> str:
    try:
        return validar_ticker(codigo)
    except TickerInvalido as erro:
        raise MercadoInvalido(str(erro)) from None


def _url_feed(url: object) -> str:
    """So `https` com host (a checagem de IP publico/SSRF e do adaptador de rede)."""
    if not isinstance(url, str):
        raise MercadoInvalido("url do feed invalida")
    texto = url.strip()
    try:
        normalizar_link(texto)
    except LinkInvalido:
        raise MercadoInvalido("url do feed invalida") from None
    if not texto.lower().startswith("https://"):
        raise MercadoInvalido("url do feed deve usar https")
    return "https://" + texto[len("https://") :]


def _exigir_int(valor: object, campo: str) -> int:
    if not isinstance(valor, int) or isinstance(valor, bool):
        raise TypeError(f"{campo} deve ser int (escala e4), nunca float")
    return valor


def _exigir_data(valor: object) -> str:
    if type(valor) is not date:
        raise TypeError("data deve ser datetime.date (nao datetime)")
    return valor.isoformat()


def _ativo(linha: sqlite3.Row) -> AtivoAcompanhado:
    return AtivoAcompanhado(
        id=linha["id"],
        codigo=linha["codigo"],
        nome=linha["nome"],
        tipo=TipoAtivo(linha["tipo"]),
        ordem=linha["ordem"],
        ativo=bool(linha["ativo"]),
        situacao=SituacaoAtivo(linha["situacao"]),
        escopo=EscopoAtivo.CASA if linha["usuario_id"] is None else EscopoAtivo.PESSOAL,
    )


def _fonte(linha: sqlite3.Row) -> FonteNoticia:
    return FonteNoticia(
        id=linha["id"], nome=linha["nome"], url=linha["url"], ativa=bool(linha["ativa"])
    )


class MercadoSqlite:
    def __init__(self, sessao: Sessao, usuario_id: int) -> None:
        self._s = sessao
        self._u = usuario_id

    @property
    def _conn(self) -> sqlite3.Connection:
        return self._s.conn

    # ------------------------------------------------------------------ ativos

    def _dono(self, escopo: EscopoAtivo) -> int | None:
        return None if EscopoAtivo(escopo) is EscopoAtivo.CASA else self._u

    def _listar(self, onde: str, somente_ativos: bool) -> list[AtivoAcompanhado]:
        filtro = " AND ativo = 1" if somente_ativos else ""
        linhas = self._conn.execute(
            f"SELECT {_COLUNAS_ATIVO} FROM ativos_acompanhados WHERE ({onde}){filtro}"
            # a casa (usuario_id nulo) primeiro; cada lista na propria ordem
            " ORDER BY usuario_id IS NOT NULL, ordem, id",
            {"u": self._u},
        )
        return [_ativo(r) for r in linhas]

    def listar_ativos(self, somente_ativos: bool = False) -> list[AtivoAcompanhado]:
        return self._listar("usuario_id IS NULL", somente_ativos)

    def listar_ativos_do_usuario(self, somente_ativos: bool = False) -> list[AtivoAcompanhado]:
        return self._listar("usuario_id IS NULL OR usuario_id = :u", somente_ativos)

    def listar_ativos_visiveis(self, somente_ativos: bool = False) -> list[AtivoAcompanhado]:
        vistos: set[str] = set()
        visiveis: list[AtivoAcompanhado] = []
        for a in self.listar_ativos_do_usuario(somente_ativos):  # a casa vem primeiro
            if a.codigo not in vistos:
                vistos.add(a.codigo)
                visiveis.append(a)
        return visiveis

    def ativos_para_coleta(self) -> list[AtivoAcompanhado]:
        """Teto de `LIMITE_CODIGOS_COLETA`: garantido ao gravar, mas reativar um usuario
        pode passar dele sem erro (comportamento aceito). O excesso e cortado aqui de forma
        deterministica: a casa primeiro, depois as listas pessoais por (ordem, id)."""
        linhas = self._conn.execute(
            f"SELECT {_COLUNAS_ATIVO} FROM ativos_acompanhados"
            f" WHERE ativo = 1 AND {_DA_COLETA}"
            " ORDER BY usuario_id IS NOT NULL, ordem, id"
        ).fetchall()
        por_codigo: dict[str, AtivoAcompanhado] = {}
        tentar: set[str] = set()
        for linha in linhas:
            a = _ativo(linha)
            por_codigo.setdefault(a.codigo, a)
            if a.situacao is not SituacaoAtivo.NAO_ENCONTRADO:
                tentar.add(a.codigo)
        return [
            replace(a, situacao=SituacaoAtivo.OK)
            if a.situacao is SituacaoAtivo.NAO_ENCONTRADO and a.codigo in tentar
            else a
            for a in list(por_codigo.values())[:LIMITE_CODIGOS_COLETA]
        ]

    def obter_ativo(self, ativo_id: int) -> AtivoAcompanhado:
        linha = self._conn.execute(
            f"SELECT {_COLUNAS_ATIVO} FROM ativos_acompanhados"
            " WHERE id = ? AND (usuario_id IS NULL OR usuario_id = ?)",
            (ativo_id, self._u),
        ).fetchone()
        if linha is None:
            raise NaoEncontrado("ativo nao encontrado")
        return _ativo(linha)

    def _novo_codigo_cabe(self, ticker: str, dono: int | None) -> None:
        """Regras de um codigo entrando numa lista (dentro da transacao do chamador)."""
        if dono is not None:
            na_casa = self._conn.execute(
                "SELECT 1 FROM ativos_acompanhados WHERE usuario_id IS NULL AND codigo = ?",
                (ticker,),
            ).fetchone()
            if na_casa is not None:
                raise JaNaCasa()
        ja_coletado = self._conn.execute(
            f"SELECT 1 FROM ativos_acompanhados WHERE codigo = ? AND {_DA_COLETA}", (ticker,)
        ).fetchone()
        if ja_coletado is None:
            (distintos,) = self._conn.execute(
                f"SELECT count(DISTINCT codigo) FROM ativos_acompanhados WHERE {_DA_COLETA}"
            ).fetchone()
            if distintos >= LIMITE_CODIGOS_COLETA:
                raise LimiteColeta()

    def adicionar_ativo(
        self,
        codigo: str,
        nome: str,
        tipo: TipoAtivo,
        escopo: EscopoAtivo = EscopoAtivo.CASA,
    ) -> AtivoAcompanhado:
        ticker, nome_ok, tipo_ok = _ticker(codigo), _nome(nome), TipoAtivo(tipo)
        dono = self._dono(escopo)
        with self._s.transacao():
            (total, maior) = self._conn.execute(
                "SELECT count(*), coalesce(max(ordem), 0) FROM ativos_acompanhados"
                " WHERE usuario_id IS ?",
                (dono,),
            ).fetchone()
            if dono is None and total >= LIMITE_ATIVOS:
                raise LimiteAtivos()
            duplicado = self._conn.execute(
                "SELECT 1 FROM ativos_acompanhados WHERE usuario_id IS ? AND codigo = ?",
                (dono, ticker),
            ).fetchone()
            if duplicado is not None:
                raise AtivoDuplicado("ja existe ativo com esse ticker")
            if dono is not None and total >= LIMITE_PESSOAL:
                raise LimiteListaPessoal()
            self._novo_codigo_cabe(ticker, dono)
            try:
                (novo_id,) = self._conn.execute(
                    "INSERT INTO ativos_acompanhados (usuario_id, codigo, nome, tipo, ordem)"
                    " VALUES (?, ?, ?, ?, ?) RETURNING id",
                    (dono, ticker, nome_ok, tipo_ok.value, maior + 1),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                if _unicidade(erro):
                    raise AtivoDuplicado("ja existe ativo com esse ticker") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
        return self.obter_ativo(novo_id)

    def atualizar_ativo(
        self,
        ativo_id: int,
        *,
        codigo: str | None = None,
        nome: str | None = None,
        tipo: TipoAtivo | None = None,
        ordem: int | None = None,
        ativo: bool | None = None,
    ) -> AtivoAcompanhado:
        campos: dict[str, object] = {"situacao": SituacaoAtivo.OK.value}
        if codigo is not None:
            campos["codigo"] = _ticker(codigo)
        if nome is not None:
            campos["nome"] = _nome(nome)
        if tipo is not None:
            campos["tipo"] = TipoAtivo(tipo).value
        if ordem is not None:
            campos["ordem"] = _exigir_int(ordem, "ordem")
        if ativo is not None:
            campos["ativo"] = 1 if ativo else 0
        sets = ", ".join(f"{c} = :{c}" for c in campos)
        with self._s.transacao():
            atual = self.obter_ativo(ativo_id)  # de outro usuario -> NaoEncontrado
            dono = self._dono(atual.escopo)
            novo_codigo = campos.get("codigo")
            if isinstance(novo_codigo, str) and novo_codigo != atual.codigo:
                self._novo_codigo_cabe(novo_codigo, dono)
            try:
                cursor = self._conn.execute(
                    f"UPDATE ativos_acompanhados SET {sets} WHERE id = :id AND usuario_id IS :dono",
                    {**campos, "id": ativo_id, "dono": dono},
                )
            except sqlite3.IntegrityError as erro:
                if _unicidade(erro):
                    raise AtivoDuplicado("ja existe ativo com esse ticker") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
            if cursor.rowcount == 0:
                raise NaoEncontrado("ativo nao encontrado")
        return self.obter_ativo(ativo_id)

    def remover_ativo(self, ativo_id: int) -> None:
        with self._s.transacao():
            cursor = self._conn.execute(
                "DELETE FROM ativos_acompanhados"
                " WHERE id = ? AND (usuario_id IS NULL OR usuario_id = ?)",
                (ativo_id, self._u),
            )
            if cursor.rowcount == 0:
                raise NaoEncontrado("ativo nao encontrado")

    def marcar_situacao_ativo(self, codigo: str, situacao: SituacaoAtivo) -> None:
        with self._s.transacao():
            self._conn.execute(
                # Sem filtro de dono: a coleta e unica e a situacao vale em todas as listas.
                "UPDATE ativos_acompanhados SET situacao = ? WHERE codigo = ?",
                (SituacaoAtivo(situacao).value, codigo.strip().upper()),
            )

    # ------------------------------------------------------------------ fontes

    def listar_fontes(self, somente_ativas: bool = False) -> list[FonteNoticia]:
        filtro = " WHERE ativa = 1" if somente_ativas else ""
        linhas = self._conn.execute(
            f"SELECT id, nome, url, ativa FROM fontes_noticias{filtro} ORDER BY id"
        )
        return [_fonte(r) for r in linhas]

    def obter_fonte(self, fonte_id: int) -> FonteNoticia:
        linha = self._conn.execute(
            "SELECT id, nome, url, ativa FROM fontes_noticias WHERE id = ?", (fonte_id,)
        ).fetchone()
        if linha is None:
            raise NaoEncontrado("fonte de noticias nao encontrada")
        return _fonte(linha)

    def adicionar_fonte(self, nome: str, url: str) -> FonteNoticia:
        nome_ok, url_ok = _nome(nome), _url_feed(url)
        with self._s.transacao():
            try:
                (novo_id,) = self._conn.execute(
                    "INSERT INTO fontes_noticias (nome, url) VALUES (?, ?) RETURNING id",
                    (nome_ok, url_ok),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                if _unicidade(erro):
                    raise FonteDuplicada("ja existe fonte com essa url") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
        return self.obter_fonte(novo_id)

    def atualizar_fonte(
        self,
        fonte_id: int,
        *,
        nome: str | None = None,
        url: str | None = None,
        ativa: bool | None = None,
    ) -> FonteNoticia:
        campos: dict[str, object] = {}
        if nome is not None:
            campos["nome"] = _nome(nome)
        if url is not None:
            campos["url"] = _url_feed(url)
        if ativa is not None:
            campos["ativa"] = 1 if ativa else 0
        if not campos:
            return self.obter_fonte(fonte_id)
        sets = ", ".join(f"{c} = :{c}" for c in campos)
        with self._s.transacao():
            try:
                cursor = self._conn.execute(
                    f"UPDATE fontes_noticias SET {sets} WHERE id = :id", {**campos, "id": fonte_id}
                )
            except sqlite3.IntegrityError as erro:
                if _unicidade(erro):
                    raise FonteDuplicada("ja existe fonte com essa url") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
            if cursor.rowcount == 0:
                raise NaoEncontrado("fonte de noticias nao encontrada")
        return self.obter_fonte(fonte_id)

    def remover_fonte(self, fonte_id: int) -> None:
        with self._s.transacao():
            cursor = self._conn.execute("DELETE FROM fontes_noticias WHERE id = ?", (fonte_id,))
            if cursor.rowcount == 0:
                raise NaoEncontrado("fonte de noticias nao encontrada")

    # ---------------------------------------------------------------- cotacoes

    def gravar_cotacoes(self, serie: str, pontos: Sequence[Ponto]) -> int:
        linhas = [
            (serie, _exigir_data(p.data), _exigir_int(p.valor_e4, "valor_e4"))
            for p in pontos
            if p.valor_e4 is not None
        ]
        if not linhas:
            return 0
        with self._s.transacao():
            try:
                self._conn.executemany(
                    "INSERT INTO cotacoes (serie, data, valor_e4) VALUES (?, ?, ?)"
                    " ON CONFLICT (serie, data) DO UPDATE SET valor_e4 = excluded.valor_e4"
                    " WHERE valor_e4 IS NOT excluded.valor_e4",
                    linhas,
                )
            except sqlite3.IntegrityError:
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
        return len(linhas)

    def serie(self, serie: str, desde: date | None = None, ate: date | None = None) -> list[Ponto]:
        sql = "SELECT data, valor_e4 FROM cotacoes WHERE serie = ?"
        parametros: list[object] = [serie]
        if desde is not None:
            sql += " AND data >= ?"
            parametros.append(_exigir_data(desde))
        if ate is not None:
            sql += " AND data <= ?"
            parametros.append(_exigir_data(ate))
        linhas = self._conn.execute(sql + " ORDER BY data", parametros)
        return [Ponto(date.fromisoformat(r[0]), r[1]) for r in linhas]

    def ultima_data(self, serie: str) -> date | None:
        (ultima,) = self._conn.execute(
            "SELECT max(data) FROM cotacoes WHERE serie = ?", (serie,)
        ).fetchone()
        return date.fromisoformat(ultima) if ultima else None

    # ---------------------------------------------------------------- noticias

    def gravar_noticias(self, fonte_id: int, noticias: Sequence[NovaNoticia]) -> int:
        agora = self._s.agora_texto()
        linhas: list[tuple[object, ...]] = []
        for n in noticias:
            titulo = " ".join(n.titulo.split())[:TAMANHO_MAXIMO_TITULO] if n.titulo else ""
            if not titulo:
                continue
            try:
                normalizado = normalizar_link(n.link)
            except LinkInvalido:
                continue
            publicada = formatar_instante(n.publicada_em) if n.publicada_em else agora
            linhas.append((fonte_id, titulo, n.link.strip(), normalizado, publicada, agora))
        if not linhas:
            return 0
        with self._s.transacao():
            antes = self._conn.total_changes
            try:
                self._conn.executemany(
                    "INSERT INTO noticias (fonte_id, titulo, link, link_normalizado,"
                    " publicada_em, coletada_em) VALUES (?, ?, ?, ?, ?, ?)"
                    " ON CONFLICT (fonte_id, link_normalizado) DO NOTHING",
                    linhas,
                )
            except sqlite3.IntegrityError as erro:
                if getattr(erro, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_FOREIGNKEY":
                    raise NaoEncontrado("fonte de noticias nao encontrada") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
            return self._conn.total_changes - antes

    def listar_noticias(self, limite: int = 20) -> list[Noticia]:
        limite = _exigir_int(limite, "limite")
        if not 1 <= limite <= MAX_NOTICIAS:
            raise MercadoInvalido(f"limite deve estar entre 1 e {MAX_NOTICIAS}")
        linhas = self._conn.execute(
            "SELECT n.id, n.fonte_id, f.nome AS fonte_nome, n.titulo, n.link,"
            " n.publicada_em, n.coletada_em"
            " FROM noticias n JOIN fontes_noticias f ON f.id = n.fonte_id"
            " WHERE n.id = (SELECT min(m.id) FROM noticias m"
            "               WHERE m.link_normalizado = n.link_normalizado)"
            " ORDER BY n.publicada_em DESC, n.id DESC LIMIT ?",
            (limite,),
        )
        return [
            Noticia(
                id=r["id"],
                fonte_id=r["fonte_id"],
                fonte_nome=r["fonte_nome"],
                titulo=r["titulo"],
                link=r["link"],
                publicada_em=ler_instante(r["publicada_em"]),
                coletada_em=ler_instante(r["coletada_em"]),
            )
            for r in linhas
        ]

    # ------------------------------------------------------------------ coletas

    def registrar_coleta(self, fonte: str, codigo_erro: str | None = None) -> None:
        agora = self._s.agora_texto()
        erro = None if codigo_erro is None else sanitizar_codigo_erro(codigo_erro)
        sucesso = agora if erro is None else None
        with self._s.transacao():
            try:
                self._conn.execute(
                    "INSERT INTO coletas (fonte, ultima_tentativa_em, ultimo_sucesso_em, erro)"
                    " VALUES (:fonte, :agora, :sucesso, :erro)"
                    " ON CONFLICT (fonte) DO UPDATE SET ultima_tentativa_em = :agora,"
                    "   ultimo_sucesso_em = coalesce(:sucesso, ultimo_sucesso_em), erro = :erro",
                    {"fonte": fonte, "agora": agora, "sucesso": sucesso, "erro": erro},
                )
            except sqlite3.IntegrityError:
                raise ViolacaoIntegridade("violacao de integridade do banco") from None

    def listar_coletas(self) -> list[Coleta]:
        linhas = self._conn.execute(
            "SELECT fonte, ultima_tentativa_em, ultimo_sucesso_em, erro FROM coletas ORDER BY fonte"
        )
        return [
            Coleta(
                fonte=r["fonte"],
                ultima_tentativa_em=ler_instante(r["ultima_tentativa_em"]),
                ultimo_sucesso_em=(
                    ler_instante(r["ultimo_sucesso_em"]) if r["ultimo_sucesso_em"] else None
                ),
                erro=r["erro"],
            )
            for r in linhas
        ]

    def ultimo_sucesso(self) -> datetime | None:
        (ultimo,) = self._conn.execute("SELECT max(ultimo_sucesso_em) FROM coletas").fetchone()
        return ler_instante(ultimo) if ultimo else None

    # ---------------------------------------------------------------- briefings

    def salvar_briefing(
        self, origem: OrigemBriefing, texto: str, fatos: Mapping[str, object]
    ) -> Briefing:
        origem_ok = OrigemBriefing(origem)
        if not isinstance(texto, str) or not (
            1 <= len(texto.strip()) <= TAMANHO_MAXIMO_TEXTO_BRIEFING
        ):
            raise MercadoInvalido("texto do briefing vazio ou longo demais")
        try:
            fatos_json = json.dumps(dict(fatos), ensure_ascii=False, sort_keys=True)
        except (TypeError, ValueError):
            raise MercadoInvalido("fatos do briefing nao serializaveis") from None
        agora = self._s.agora_texto()
        with self._s.transacao():
            (novo_id,) = self._conn.execute(
                "INSERT INTO briefings (gerado_em, origem, texto, fatos_json)"
                " VALUES (?, ?, ?, ?) RETURNING id",
                (agora, origem_ok.value, texto.strip(), fatos_json),
            ).fetchone()
        return Briefing(
            id=novo_id,
            gerado_em=ler_instante(agora),
            origem=origem_ok,
            texto=texto.strip(),
            fatos=json.loads(fatos_json),
        )

    def ultimo_briefing(self) -> Briefing | None:
        linha = self._conn.execute(
            "SELECT id, gerado_em, origem, texto, fatos_json FROM briefings"
            " ORDER BY gerado_em DESC, id DESC LIMIT 1"
        ).fetchone()
        if linha is None:
            return None
        return Briefing(
            id=linha["id"],
            gerado_em=ler_instante(linha["gerado_em"]),
            origem=OrigemBriefing(linha["origem"]),
            texto=linha["texto"],
            fatos=json.loads(linha["fatos_json"]),
        )

    # ----------------------------------------------------------------- retencao

    def aplicar_retencao(self) -> tuple[int, int]:
        agora = self._s.agora()
        if agora.tzinfo is None:
            agora = agora.replace(tzinfo=UTC)
        corte_noticias = formatar_instante(agora - timedelta(days=RETENCAO_NOTICIAS_DIAS))
        corte_cotacoes = anos_antes(agora.astimezone(UTC).date(), RETENCAO_COTACOES_ANOS)
        with self._s.transacao():
            noticias = self._conn.execute(
                "DELETE FROM noticias WHERE publicada_em < ?", (corte_noticias,)
            ).rowcount
            cotacoes = self._conn.execute(
                "DELETE FROM cotacoes WHERE data < ?", (corte_cotacoes.isoformat(),)
            ).rowcount
        return noticias, cotacoes
