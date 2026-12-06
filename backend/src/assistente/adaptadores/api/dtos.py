"""DTOs Pydantic da API (`/api/v1`). Dinheiro sempre em centavos `int`; datas ISO-8601.

Os DTOs sao montados explicitamente a partir dos registros das portas (nunca expomos
linhas cruas do banco: `fitid`, `hash_unico`, `descricao_hash` etc. ficam de fora).
"""

from dataclasses import asdict
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from assistente.aplicacao.analise import Comparativo, ResultadoAnalise
from assistente.aplicacao.corrigir_categoria import ResultadoCorrecao
from assistente.aplicacao.importar_extrato import ResumoImportacao
from assistente.aplicacao.mercado import (
    AtivoMercado,
    IndicadorMercado,
    ResumoMercado,
    SerieMercado,
)
from assistente.aplicacao.meses import MesComTransacoes
from assistente.aplicacao.resumo import ResumoDoMes
from assistente.dominio.analise import TotaisAnalise
from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.mercado import (
    Grandeza,
    OrigemBriefing,
    Periodicidade,
    Ponto,
    SituacaoAtivo,
    TipoAtivo,
)
from assistente.dominio.orcamento import LIMITE_MAXIMO_CENTAVOS, Orcamento
from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.fila import StatusTarefa, Tarefa
from assistente.portas.mercado import (
    AtivoAcompanhado,
    Briefing,
    EscopoAtivo,
    FonteNoticia,
    Noticia,
)
from assistente.portas.repositorio import MAX_POR_PAGINA, Conta, Importacao, TransacaoRegistro

__all__ = [
    "PADRAO_MES",
    "AnaliseDto",
    "CategoriaDto",
    "ContaDto",
    "CorrecaoDto",
    "CorrecaoEntrada",
    "ImportacaoDto",
    "MesDto",
    "NovaCategoriaEntrada",
    "OrcamentoDto",
    "OrcamentoEntrada",
    "PaginaTransacoesDto",
    "PerfisDto",
    "ReprocessarDto",
    "RegraDto",
    "RegraEntrada",
    "ResumoDto",
    "ResumoImportacaoDto",
    "SaudeDto",
    "TarefaDto",
    "TransacaoDto",
    "AtualizarCategoriaEntrada",
    "AtivoDto",
    "AtivoMercadoDto",
    "AtualizarAtivoEntrada",
    "AtualizarFonteEntrada",
    "BriefingDto",
    "FonteNoticiaDto",
    "IndicadorDto",
    "MercadoDto",
    "NoticiaDto",
    "NovaFonteEntrada",
    "NovoAtivoEntrada",
    "PontoDto",
    "SerieAtivoDto",
    "SerieMercadoDto",
    "TarefaEnfileiradaDto",
]

# AAAA-MM com ano >= 0001 e mes 01..12 (sem lookahead: o regex do Pydantic e o do Rust).
PADRAO_MES = r"^([1-9][0-9]{3}|0[1-9][0-9]{2}|00[1-9][0-9]|000[1-9])-(0[1-9]|1[0-2])$"
TAMANHO_MAXIMO_NOME = 60

NomeCategoria = Annotated[str, Field(min_length=1, max_length=TAMANHO_MAXIMO_NOME)]
IdPositivo = Annotated[int, Field(ge=1)]


class _Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ------------------------------------------------------------------- importacoes


class ResumoImportacaoDto(BaseModel):
    id: int
    formato: Literal["ofx", "csv"]
    conta_id: int
    total: int
    novas: int
    duplicadas: int
    possiveis_duplicatas: int
    classificadas_por_regra: int
    enfileiradas: int
    ja_importado: bool

    @classmethod
    def de(cls, r: ResumoImportacao) -> "ResumoImportacaoDto":
        return cls(
            id=r.id,
            formato=r.formato,
            conta_id=r.conta_id,
            total=r.total,
            novas=r.novas,
            duplicadas=r.duplicadas,
            possiveis_duplicatas=r.possiveis_duplicatas,
            classificadas_por_regra=r.classificadas_por_regra,
            enfileiradas=r.enfileiradas,
            ja_importado=r.ja_importado,
        )


class ImportacaoDto(BaseModel):
    id: int
    formato: Literal["ofx", "csv"]
    conta_id: int
    total: int
    novas: int
    duplicadas: int
    possiveis_duplicatas: int
    classificadas_por_regra: int
    enfileiradas: int
    criada_em: datetime

    @classmethod
    def de(cls, i: Importacao) -> "ImportacaoDto":
        c = i.contadores
        return cls(
            id=i.id,
            formato=i.formato,
            conta_id=i.conta_id,
            total=c.total,
            novas=c.novas,
            duplicadas=c.duplicadas,
            possiveis_duplicatas=c.possiveis_duplicatas,
            classificadas_por_regra=c.classificadas_por_regra,
            enfileiradas=c.enfileiradas,
            criada_em=i.criada_em,
        )


# ------------------------------------------------------------------------ contas


class ContaDto(BaseModel):
    id: int
    banco: str
    numero_mascarado: str | None
    apelido: str | None

    @classmethod
    def de(cls, c: Conta) -> "ContaDto":
        return cls(id=c.id, banco=c.banco, numero_mascarado=c.numero_mascarado, apelido=c.apelido)


# -------------------------------------------------------------------- transacoes


class TransacaoDto(BaseModel):
    id: int
    conta_id: int
    importacao_id: int
    formato: Literal["ofx", "csv"]
    data: date
    descricao: str
    valor_centavos: int
    sinal: Sinal
    categoria_id: int | None
    origem: Origem | None
    estado: Estado
    confianca: float | None
    sugestao_categoria_id: int | None
    possivel_duplicata: bool

    @classmethod
    def de(cls, t: TransacaoRegistro) -> "TransacaoDto":
        return cls(
            id=t.id,
            conta_id=t.conta_id,
            importacao_id=t.importacao_id,
            formato=t.formato,
            data=t.data,
            descricao=t.descricao,
            valor_centavos=t.valor_centavos,
            sinal=t.sinal,
            categoria_id=t.categoria_id,
            origem=t.origem,
            estado=t.estado,
            confianca=t.confianca,
            sugestao_categoria_id=t.sugestao_categoria_id,
            possivel_duplicata=t.possivel_duplicata,
        )


class PaginaTransacoesDto(BaseModel):
    itens: list[TransacaoDto]
    total: int
    pagina: int
    por_pagina: int = Field(le=MAX_POR_PAGINA)


class CorrecaoEntrada(_Entrada):
    categoria_id: IdPositivo
    criar_regra: bool = True


class CorrecaoDto(BaseModel):
    transacao: TransacaoDto
    regra_criada: bool
    motivo: str | None = None
    reaplicadas: int

    @classmethod
    def de(cls, r: ResultadoCorrecao) -> "CorrecaoDto":
        return cls(
            transacao=TransacaoDto.de(r.transacao),
            regra_criada=r.regra_criada,
            motivo=r.motivo,
            reaplicadas=r.reaplicadas,
        )


# -------------------------------------------------------------------- categorias


class CategoriaDto(BaseModel):
    id: int
    nome: str
    tipo: TipoCategoria
    padrao: bool
    ativa: bool
    protegida: bool
    investimento: bool

    @classmethod
    def de(cls, c: Categoria) -> "CategoriaDto":
        assert c.id is not None
        return cls(
            id=c.id,
            nome=c.nome,
            tipo=c.tipo,
            padrao=c.padrao,
            ativa=c.ativa,
            protegida=c.protegida,
            investimento=c.investimento,
        )


class NovaCategoriaEntrada(_Entrada):
    nome: NomeCategoria
    tipo: TipoCategoria


class AtualizarCategoriaEntrada(_Entrada):
    nome: NomeCategoria | None = None
    ativa: bool | None = None
    investimento: bool | None = None


# -------------------------------------------------------------------- orcamentos


class OrcamentoDto(BaseModel):
    categoria_id: int
    limite_centavos: int

    @classmethod
    def de(cls, o: Orcamento) -> "OrcamentoDto":
        return cls(categoria_id=o.categoria_id, limite_centavos=o.limite_centavos)


class OrcamentoEntrada(_Entrada):
    limite_centavos: Annotated[int, Field(ge=1, le=LIMITE_MAXIMO_CENTAVOS)]


# ------------------------------------------------------------------------ regras


class RegraDto(BaseModel):
    id: int
    padrao: str
    sinal: Sinal
    categoria_id: int
    ativa: bool

    @classmethod
    def de(cls, r: Regra) -> "RegraDto":
        assert r.id is not None
        return cls(
            id=r.id, padrao=r.padrao, sinal=r.sinal, categoria_id=r.categoria_id, ativa=r.ativa
        )


class RegraEntrada(_Entrada):
    ativa: bool


# ------------------------------------------------------------------------ resumo


class ResumoCategoriaDto(BaseModel):
    categoria_id: int
    nome: str
    tipo: TipoCategoria
    total_centavos: int
    percentual: Decimal | None
    quantidade: int


class SemCategoriaDto(BaseModel):
    quantidade: int
    saidas: int
    entradas: int


class SaldoInformadoDto(BaseModel):
    conta_id: int
    apelido: str | None
    data: date | None
    valor_centavos: int | None


class ResumoDto(BaseModel):
    """RF-08. Todos os valores em centavos; `percentual` como decimal exato (texto)."""

    mes: str
    entradas: int
    saidas: int
    saldo_mes: int
    no_vermelho: bool
    neutras: int
    por_categoria: list[ResumoCategoriaDto]
    sem_categoria: SemCategoriaDto
    possiveis_duplicatas: int
    saldos_informados: list[SaldoInformadoDto]

    @classmethod
    def de(cls, r: ResumoDoMes) -> "ResumoDto":
        m = r.resumo
        return cls(
            mes=m.mes,
            entradas=m.entradas,
            saidas=m.saidas,
            saldo_mes=m.saldo_mes,
            no_vermelho=m.no_vermelho,
            neutras=m.neutras,
            por_categoria=[
                ResumoCategoriaDto(
                    categoria_id=c.categoria_id,
                    nome=c.nome,
                    tipo=c.tipo,
                    total_centavos=c.total_centavos,
                    percentual=c.percentual,
                    quantidade=c.quantidade,
                )
                for c in m.por_categoria
            ],
            sem_categoria=SemCategoriaDto(
                quantidade=m.sem_categoria.quantidade,
                saidas=m.sem_categoria.saidas,
                entradas=m.sem_categoria.entradas,
            ),
            possiveis_duplicatas=m.possiveis_duplicatas,
            saldos_informados=[
                SaldoInformadoDto(
                    conta_id=s.conta_id,
                    apelido=s.apelido,
                    data=s.data,
                    valor_centavos=s.valor_centavos,
                )
                for s in r.saldos_informados
            ],
        )


# ----------------------------------------------------------- classificacao/tarefas


class ReprocessarDto(BaseModel):
    enfileiradas: int


class TarefaDto(BaseModel):
    """Sem dados financeiros: `itens` e so a quantidade de transacoes do lote.
    `criada_em` (UTC) permite medir ha quanto tempo a tarefa espera na fila."""

    id: int
    tipo: str
    status: StatusTarefa
    tentativas: int
    erro: str | None
    itens: int
    criada_em: datetime

    @classmethod
    def de(cls, t: Tarefa) -> "TarefaDto":
        return cls(
            id=t.id,
            tipo=t.tipo,
            status=t.status,
            tentativas=t.tentativas,
            erro=t.erro,
            itens=len(t.itens),
            criada_em=t.criada_em,
        )


class MesDto(BaseModel):
    """Mes com transacoes (`GET /meses`). Totais em centavos, iguais aos de `/resumo`."""

    mes: str = Field(pattern=PADRAO_MES)
    quantidade: int
    entradas: int
    saidas: int
    saldo_mes: int
    no_vermelho: bool
    primeira_data: date
    ultima_data: date

    @classmethod
    def de(cls, m: MesComTransacoes) -> "MesDto":
        return cls(
            mes=m.mes,
            quantidade=m.quantidade,
            entradas=m.entradas,
            saidas=m.saidas,
            saldo_mes=m.saldo_mes,
            no_vermelho=m.no_vermelho,
            primeira_data=m.primeira_data,
            ultima_data=m.ultima_data,
        )


class PerfisDto(BaseModel):
    """Somente os nomes dos perfis CSV (nunca conteudo nem caminho)."""

    nomes: list[str]


class SaudeDto(BaseModel):
    banco: Literal["ok", "erro"]
    ia: Literal["online", "offline"]
    tarefas_pendentes: int


# ----------------------------------------------------------------------- analise


class InvestidoDto(BaseModel):
    aplicado: int
    resgatado: int
    liquido: int


class TotaisAnaliseDto(BaseModel):
    entradas: int
    saidas: int
    saldo: int
    investido: InvestidoDto

    @classmethod
    def de_totais(cls, t: TotaisAnalise) -> "TotaisAnaliseDto":
        return cls(
            entradas=t.entradas,
            saidas=t.saidas,
            saldo=t.saldo,
            investido=InvestidoDto(
                aplicado=t.investido.aplicado,
                resgatado=t.investido.resgatado,
                liquido=t.investido.liquido,
            ),
        )


class ComparativoDto(TotaisAnaliseDto):
    """Totais do periodo anterior (mesmo numero de dias; meses cheios deslocam por meses)."""

    de: date
    ate: date

    @classmethod
    def de_comparativo(cls, c: Comparativo) -> "ComparativoDto":
        base = TotaisAnaliseDto.de_totais(c.totais)
        return cls(**base.model_dump(), de=c.de, ate=c.ate)


class MesAnaliseDto(BaseModel):
    mes: str = Field(pattern=PADRAO_MES)
    entradas: int
    saidas: int
    saldo: int
    neutras: int
    investido_liquido: int
    quantidade: int
    parcial: bool
    sem_extrato: bool


class CelulaAnaliseDto(BaseModel):
    """Total do mes na categoria (orientacao do `tipo`, como `/resumo`); so nao vazias."""

    mes: str = Field(pattern=PADRAO_MES)
    categoria_id: int | None
    tipo: TipoCategoria
    total_centavos: int
    quantidade: int


class OrcamentoAnaliseDto(BaseModel):
    categoria_id: int
    limite_periodo: int
    gasto: int
    restante_centavos: int
    percentual: Decimal | None
    situacao: Literal["ok", "atencao", "estourou"]


class ItemGastoDto(BaseModel):
    transacao_id: int
    data: date
    descricao: str
    categoria_id: int | None
    valor_centavos: int


class InsightDto(BaseModel):
    """Insight tipado: so `tipo` + numeros (sem texto livre). `descricao`/`itens` repetem
    descricoes que o app ja mostra nas transacoes."""

    tipo: Literal[
        "categoria_acima_media",
        "categoria_abaixo_media",
        "maiores_gastos",
        "recorrente",
        "meta_estourada",
        "meta_em_atencao",
    ]
    categoria_id: int | None = None
    valor_centavos: int | None = None
    referencia_centavos: int | None = None
    variacao: Decimal | None = None
    transacao_ids: list[int] | None = None
    descricao: str | None = None
    itens: list[ItemGastoDto] | None = None


class RecorrentesDto(BaseModel):
    """Resumo dos gastos recorrentes detectados (soma calculada no dominio)."""

    quantidade: int
    total_mensal_centavos: int


class AnaliseDto(BaseModel):
    """`GET /analise` (RF-01): cubo mes x categoria, totais, comparativo, metas e insights."""

    de: date
    ate: date
    meses: list[MesAnaliseDto]
    categorias: list[ResumoCategoriaDto]
    celulas: list[CelulaAnaliseDto]
    sem_categoria: SemCategoriaDto
    totais: TotaisAnaliseDto
    comparativo: ComparativoDto | None
    orcamentos: list[OrcamentoAnaliseDto]
    insights: list[InsightDto]
    recorrentes: RecorrentesDto

    @classmethod
    def de_resultado(cls, r: ResultadoAnalise) -> "AnaliseDto":
        c = r.cubo
        return cls(
            de=r.periodo.de,
            ate=r.periodo.ate,
            meses=[MesAnaliseDto(**asdict(m)) for m in c.meses],
            categorias=[ResumoCategoriaDto(**asdict(k)) for k in c.categorias],
            celulas=[CelulaAnaliseDto(**asdict(x)) for x in c.celulas],
            sem_categoria=SemCategoriaDto(**asdict(c.sem_categoria)),
            totais=TotaisAnaliseDto.de_totais(c.totais),
            comparativo=(ComparativoDto.de_comparativo(r.comparativo) if r.comparativo else None),
            orcamentos=[OrcamentoAnaliseDto(**asdict(o)) for o in c.orcamentos],
            insights=[
                InsightDto(
                    tipo=i.tipo.value,
                    categoria_id=i.categoria_id,
                    valor_centavos=i.valor_centavos,
                    referencia_centavos=i.referencia_centavos,
                    variacao=i.variacao,
                    transacao_ids=list(i.transacao_ids) or None,
                    descricao=i.descricao,
                    itens=[ItemGastoDto(**asdict(x)) for x in i.itens] or None,
                )
                for i in r.insights
            ],
            recorrentes=RecorrentesDto(**asdict(r.recorrentes)),
        )


# ----------------------------------------------------------------------- mercado
# Valores sempre inteiros: precos em `valor_e4` (x 10^4) e taxas/variacoes em `taxa_e4`
# (pontos percentuais x 10^4). Nunca float.

TAMANHO_MAXIMO_NOME_MERCADO = 80
TAMANHO_MAXIMO_URL_FEED = 500

NomeMercado = Annotated[str, Field(min_length=1, max_length=TAMANHO_MAXIMO_NOME_MERCADO)]
# O formato do ticker e validado no dominio (`validar_ticker`), apos normalizar.
CodigoAtivo = Annotated[str, Field(min_length=1, max_length=20)]
UrlFeed = Annotated[str, Field(min_length=1, max_length=TAMANHO_MAXIMO_URL_FEED)]


class IndicadorDto(BaseModel):
    """Indicador do BCB. `grandeza=taxa`: `taxa_e4` e o ultimo publicado (Selic/CDI em % a.a.;
    IPCA em % no mes) e `valor_e4` e null. `grandeza=valor` (PTAX, R$ por US$): o contrario.
    `acumulado_12m_e4`: CDI e IPCA acumulados em 12 meses (demais: null)."""

    codigo: str
    nome: str
    periodicidade: Periodicidade
    grandeza: Grandeza
    taxa_e4: int | None
    valor_e4: int | None
    acumulado_12m_e4: int | None
    data_referencia: date | None
    estado: Literal["ok", "desatualizado", "sem_dados"]

    @classmethod
    def de(cls, i: IndicadorMercado) -> "IndicadorDto":
        return cls(
            codigo=i.codigo,
            nome=i.nome,
            periodicidade=i.periodicidade,
            grandeza=i.grandeza,
            taxa_e4=i.taxa_e4,
            valor_e4=i.valor_e4,
            acumulado_12m_e4=i.acumulado_12m_e4,
            data_referencia=i.data_referencia,
            estado=i.estado.value,
        )


class AtivoMercadoDto(BaseModel):
    """Ativo com ultimo fechamento (`valor_e4`) e variacoes (`taxa_e4`). `escopo`: `casa`
    (lista da casa) ou `pessoal` (lista de quem pediu); um codigo nas duas vem como `casa`."""

    id: int
    codigo: str
    nome: str
    tipo: TipoAtivo
    situacao: SituacaoAtivo
    ultimo_valor_e4: int | None
    data_referencia: date | None
    variacao_dia_e4: int | None
    variacao_12m_e4: int | None
    sparkline_e4: list[int]
    estado: Literal["ok", "desatualizado", "sem_dados"]
    escopo: EscopoAtivo

    @classmethod
    def de(cls, a: AtivoMercado) -> "AtivoMercadoDto":
        return cls(
            id=a.id,
            codigo=a.codigo,
            nome=a.nome,
            tipo=a.tipo,
            situacao=a.situacao,
            ultimo_valor_e4=a.ultimo_valor_e4,
            data_referencia=a.data_referencia,
            variacao_dia_e4=a.variacao_dia_e4,
            variacao_12m_e4=a.variacao_12m_e4,
            sparkline_e4=list(a.sparkline_e4),
            estado=a.estado.value,
            escopo=a.escopo,
        )


class MercadoDto(BaseModel):
    indicadores: list[IndicadorDto]
    ativos: list[AtivoMercadoDto]
    ultima_coleta: datetime | None

    @classmethod
    def de(cls, r: ResumoMercado) -> "MercadoDto":
        return cls(
            indicadores=[IndicadorDto.de(i) for i in r.indicadores],
            ativos=[AtivoMercadoDto.de(a) for a in r.ativos],
            ultima_coleta=r.ultima_coleta,
        )


class PontoDto(BaseModel):
    data: date
    valor_e4: int


def _pontos(pontos: list[Ponto]) -> list[PontoDto]:
    return [PontoDto(data=p.data, valor_e4=p.valor_e4) for p in pontos if p.valor_e4 is not None]


class SerieAtivoDto(BaseModel):
    """Pontos em base 100 (`valor_e4`: 1000000 = 100). Lista vazia = sem dados."""

    codigo: str
    nome: str | None
    pontos: list[PontoDto]


class SerieMercadoDto(BaseModel):
    periodo: Literal["1m", "6m", "1a", "5a"]
    inicio: date
    series: list[SerieAtivoDto]
    cdi: list[PontoDto]

    @classmethod
    def de(cls, s: SerieMercado) -> "SerieMercadoDto":
        return cls(
            periodo=s.periodo,
            inicio=s.inicio,
            series=[
                SerieAtivoDto(codigo=a.codigo, nome=a.nome, pontos=_pontos(a.pontos))
                for a in s.series
            ],
            cdi=_pontos(s.cdi),
        )


class AtivoDto(BaseModel):
    """Ativo acompanhado. `escopo`: `casa` (so o admin edita) ou `pessoal` (so o dono ve)."""

    id: int
    codigo: str
    nome: str
    tipo: TipoAtivo
    ordem: int
    ativo: bool
    situacao: SituacaoAtivo
    escopo: EscopoAtivo

    @classmethod
    def de(cls, a: AtivoAcompanhado) -> "AtivoDto":
        return cls(
            id=a.id,
            codigo=a.codigo,
            nome=a.nome,
            tipo=a.tipo,
            ordem=a.ordem,
            ativo=a.ativo,
            situacao=a.situacao,
            escopo=a.escopo,
        )


class NovoAtivoEntrada(_Entrada):
    codigo: CodigoAtivo
    nome: NomeMercado
    tipo: TipoAtivo
    escopo: EscopoAtivo = Field(
        default=EscopoAtivo.PESSOAL,
        description="`pessoal` (padrao) ou `casa` (so o admin; senao 403 `so_admin`)",
    )


class AtualizarAtivoEntrada(_Entrada):
    codigo: CodigoAtivo | None = None
    nome: NomeMercado | None = None
    tipo: TipoAtivo | None = None
    ordem: Annotated[int, Field(ge=0, le=1000)] | None = None
    ativo: bool | None = None


class FonteNoticiaDto(BaseModel):
    id: int
    nome: str
    url: str
    ativa: bool

    @classmethod
    def de(cls, f: FonteNoticia) -> "FonteNoticiaDto":
        return cls(id=f.id, nome=f.nome, url=f.url, ativa=f.ativa)


class NovaFonteEntrada(_Entrada):
    nome: NomeMercado
    url: UrlFeed


class AtualizarFonteEntrada(_Entrada):
    nome: NomeMercado | None = None
    url: UrlFeed | None = None
    ativa: bool | None = None


class NoticiaDto(BaseModel):
    id: int
    fonte_id: int
    fonte_nome: str
    titulo: str
    link: str
    publicada_em: datetime

    @classmethod
    def de(cls, n: Noticia) -> "NoticiaDto":
        return cls(
            id=n.id,
            fonte_id=n.fonte_id,
            fonte_nome=n.fonte_nome,
            titulo=n.titulo,
            link=n.link,
            publicada_em=n.publicada_em,
        )


class TarefaEnfileiradaDto(BaseModel):
    tarefa_id: int


class BriefingDto(BaseModel):
    """Resumo do dia. Os fatos usados ficam guardados no banco (auditoria), fora da API."""

    id: int
    gerado_em: datetime
    origem: OrigemBriefing
    texto: str

    @classmethod
    def de(cls, b: Briefing) -> "BriefingDto":
        return cls(id=b.id, gerado_em=b.gerado_em, origem=b.origem, texto=b.texto)
