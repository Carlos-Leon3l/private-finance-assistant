/**
 * ARQUIVO GERADO por `npm run gerar:api` a partir de openapi.json. Nao edite a mao.
 */

export interface paths {
    "/api/v1/acesso/estado": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Se a instalacao ja tem admin (publico) */
        get: operations["estado_api_v1_acesso_estado_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/acesso/primeiro-admin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Configura o primeiro admin (so pelo proprio PC) e ja abre a sessao */
        post: operations["primeiro_admin_api_v1_acesso_primeiro_admin_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/analise": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Cubo mes x categoria do periodo, investido, comparativo, metas e insights */
        get: operations["analise_api_v1_analise_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/briefing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ultimo resumo do dia (404 se ainda nao houver) */
        get: operations["briefing_api_v1_briefing_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categorias": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista */
        get: operations["listar_api_v1_categorias_get"];
        put?: never;
        /** Cria uma categoria */
        post: operations["criar_api_v1_categorias_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categorias/{categoria_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Exclui (em uso exige mover_para) */
        delete: operations["excluir_api_v1_categorias__categoria_id__delete"];
        options?: never;
        head?: never;
        /** Renomeia, ativa/desativa e/ou marca investimento (tudo ou nada) */
        patch: operations["atualizar_api_v1_categorias__categoria_id__patch"];
        trace?: never;
    };
    "/api/v1/classificacao/reprocessar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Enfileira para a IA as transacoes sem categoria (e em revisao, se pedido) */
        post: operations["reprocessar_classificacao_api_v1_classificacao_reprocessar_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/contas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista as contas */
        get: operations["listar_contas_api_v1_contas_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/convites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Convites pendentes (sem o codigo) */
        get: operations["convites_api_v1_convites_get"];
        put?: never;
        /** Gera um convite de uso unico (24 h); o codigo so aparece nesta resposta */
        post: operations["criar_convite_api_v1_convites_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/convites/{convite_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoga um convite pendente */
        delete: operations["revogar_api_v1_convites__convite_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/convites/aceitar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Aceita um convite: cria a conta, as categorias padrao e ja abre a sessao */
        post: operations["aceitar_api_v1_convites_aceitar_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/eu": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Usuario atual */
        get: operations["eu_api_v1_eu_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Altera o proprio nome */
        patch: operations["atualizar_eu_api_v1_eu_patch"];
        trace?: never;
    };
    "/api/v1/eu/sair-de-todos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Encerra todas as sessoes do usuario, inclusive a atual */
        post: operations["sair_de_todas_api_v1_eu_sair_de_todos_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/eu/senha": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Troca a propria senha (encerra as outras sessoes) */
        post: operations["trocar_minha_senha_api_v1_eu_senha_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/importacoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista as importacoes */
        get: operations["listar_api_v1_importacoes_get"];
        put?: never;
        /** Importa um extrato OFX ou CSV */
        post: operations["importar_api_v1_importacoes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/importacoes/{importacao_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Desfaz uma importacao */
        delete: operations["desfazer_api_v1_importacoes__importacao_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/mercado": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Indicadores do BCB, ativos da casa e da lista pessoal (variacoes) e a ultima coleta */
        get: operations["mercado_api_v1_mercado_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/mercado/ativos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista da casa e depois a lista pessoal (inclusive os desligados), cada uma na sua ordem */
        get: operations["listar_ativos_api_v1_mercado_ativos_get"];
        put?: never;
        /** Acompanha um ticker na lista pessoal (no maximo 20) ou na da casa (so admin, no maximo 30); ate 120 codigos distintos coletados */
        post: operations["criar_ativo_api_v1_mercado_ativos_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/mercado/ativos/{ativo_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Deixa de acompanhar o ativo */
        delete: operations["remover_ativo_api_v1_mercado_ativos__ativo_id__delete"];
        options?: never;
        head?: never;
        /** Edita ticker, nome, tipo, ordem ou se esta ligado (volta a situacao a ok) */
        patch: operations["atualizar_ativo_api_v1_mercado_ativos__ativo_id__patch"];
        trace?: never;
    };
    "/api/v1/mercado/atualizar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Enfileira a coleta de mercado no worker (idempotente) */
        post: operations["atualizar_api_v1_mercado_atualizar_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/mercado/serie": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Series em base 100 no periodo, com o CDI acumulado como referencia */
        get: operations["serie_api_v1_mercado_serie_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/meses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Meses com transacoes (mais recente primeiro) e seus totais (centavos) */
        get: operations["meses_api_v1_meses_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/noticias": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Manchetes mais recentes (sem duplicatas entre feeds) */
        get: operations["noticias_api_v1_noticias_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/noticias/fontes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fontes de noticias (feeds RSS/Atom) */
        get: operations["listar_fontes_api_v1_noticias_fontes_get"];
        put?: never;
        /** Cadastra um feed (so https; so admin) */
        post: operations["criar_fonte_api_v1_noticias_fontes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/noticias/fontes/{fonte_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a fonte e as manchetes dela (so admin) */
        delete: operations["remover_fonte_api_v1_noticias_fontes__fonte_id__delete"];
        options?: never;
        head?: never;
        /** Edita nome, URL ou se a fonte esta ativa (so admin) */
        patch: operations["atualizar_fonte_api_v1_noticias_fontes__fonte_id__patch"];
        trace?: never;
    };
    "/api/v1/orcamentos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista as metas */
        get: operations["listar_api_v1_orcamentos_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orcamentos/{categoria_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Define (ou troca) a meta mensal de uma categoria de saida */
        put: operations["definir_api_v1_orcamentos__categoria_id__put"];
        post?: never;
        /** Remove a meta de uma categoria */
        delete: operations["remover_api_v1_orcamentos__categoria_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/perfis": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Nomes dos perfis CSV disponiveis (sem conteudo nem caminho) */
        get: operations["perfis_api_v1_perfis_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/redefinicoes/usar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Usa um codigo de redefinicao: grava a nova senha e encerra todas as sessoes */
        post: operations["usar_codigo_redefinicao_api_v1_redefinicoes_usar_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/regras": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista as regras */
        get: operations["listar_regras_api_v1_regras_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/regras/{regra_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Exclui uma regra */
        delete: operations["excluir_regra_api_v1_regras__regra_id__delete"];
        options?: never;
        head?: never;
        /** Ativa/desativa uma regra */
        patch: operations["atualizar_regra_api_v1_regras__regra_id__patch"];
        trace?: never;
    };
    "/api/v1/resumo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Resumo mensal deterministico (centavos) */
        get: operations["resumo_api_v1_resumo_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/saude": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Saude do banco e da IA */
        get: operations["saude_api_v1_saude_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessao": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Entra (login e senha) e abre a sessao em cookie HttpOnly */
        post: operations["abrir_sessao_api_v1_sessao_post"];
        /** Sai (encerra a sessao atual) */
        delete: operations["encerrar_sessao_api_v1_sessao_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tarefas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista tarefas */
        get: operations["listar_tarefas_api_v1_tarefas_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/transacoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lista transacoes (data desc) com filtros e paginacao */
        get: operations["listar_transacoes_api_v1_transacoes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/transacoes/{transacao_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Corrige a categoria (e, por padrao, cria uma regra) */
        patch: operations["corrigir_api_v1_transacoes__transacao_id__patch"];
        trace?: never;
    };
    "/api/v1/usuarios": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Pessoas da casa, com o dia do ultimo acesso */
        get: operations["usuarios_api_v1_usuarios_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/usuarios/{usuario_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Muda papel e/ou estado (desativar encerra as sessoes da pessoa) */
        patch: operations["alterar_usuario_api_v1_usuarios__usuario_id__patch"];
        trace?: never;
    };
    "/api/v1/usuarios/{usuario_id}/redefinicao": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Gera um codigo de redefinicao de senha (30 min); revoga os anteriores */
        post: operations["criar_redefinicao_api_v1_usuarios__usuario_id__redefinicao_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AceitarConviteEntrada */
        AceitarConviteEntrada: {
            /** Codigo */
            codigo: string;
            /** Login */
            login: string;
            /** Nome */
            nome: string;
            /** Senha */
            senha: string;
        };
        /** AlterarPessoaEntrada */
        AlterarPessoaEntrada: {
            /** Estado */
            estado?: ("ativo" | "desativado") | null;
            /** Papel */
            papel?: ("admin" | "membro") | null;
        };
        /**
         * AnaliseDto
         * @description `GET /analise` (RF-01): cubo mes x categoria, totais, comparativo, metas e insights.
         */
        AnaliseDto: {
            /**
             * Ate
             * Format: date
             */
            ate: string;
            /** Categorias */
            categorias: components["schemas"]["ResumoCategoriaDto"][];
            /** Celulas */
            celulas: components["schemas"]["CelulaAnaliseDto"][];
            comparativo: components["schemas"]["ComparativoDto"] | null;
            /**
             * De
             * Format: date
             */
            de: string;
            /** Insights */
            insights: components["schemas"]["InsightDto"][];
            /** Meses */
            meses: components["schemas"]["MesAnaliseDto"][];
            /** Orcamentos */
            orcamentos: components["schemas"]["OrcamentoAnaliseDto"][];
            recorrentes: components["schemas"]["RecorrentesDto"];
            sem_categoria: components["schemas"]["SemCategoriaDto"];
            totais: components["schemas"]["TotaisAnaliseDto"];
        };
        /**
         * AtivoDto
         * @description Ativo acompanhado. `escopo`: `casa` (so o admin edita) ou `pessoal` (so o dono ve).
         */
        AtivoDto: {
            /** Ativo */
            ativo: boolean;
            /** Codigo */
            codigo: string;
            escopo: components["schemas"]["EscopoAtivo"];
            /** Id */
            id: number;
            /** Nome */
            nome: string;
            /** Ordem */
            ordem: number;
            situacao: components["schemas"]["SituacaoAtivo"];
            tipo: components["schemas"]["TipoAtivo"];
        };
        /**
         * AtivoMercadoDto
         * @description Ativo com ultimo fechamento (`valor_e4`) e variacoes (`taxa_e4`). `escopo`: `casa`
         *     (lista da casa) ou `pessoal` (lista de quem pediu); um codigo nas duas vem como `casa`.
         */
        AtivoMercadoDto: {
            /** Codigo */
            codigo: string;
            /** Data Referencia */
            data_referencia: string | null;
            escopo: components["schemas"]["EscopoAtivo"];
            /**
             * Estado
             * @enum {string}
             */
            estado: "ok" | "desatualizado" | "sem_dados";
            /** Id */
            id: number;
            /** Nome */
            nome: string;
            situacao: components["schemas"]["SituacaoAtivo"];
            /** Sparkline E4 */
            sparkline_e4: number[];
            tipo: components["schemas"]["TipoAtivo"];
            /** Ultimo Valor E4 */
            ultimo_valor_e4: number | null;
            /** Variacao 12M E4 */
            variacao_12m_e4: number | null;
            /** Variacao Dia E4 */
            variacao_dia_e4: number | null;
        };
        /** AtualizarAtivoEntrada */
        AtualizarAtivoEntrada: {
            /** Ativo */
            ativo?: boolean | null;
            /** Codigo */
            codigo?: string | null;
            /** Nome */
            nome?: string | null;
            /** Ordem */
            ordem?: number | null;
            tipo?: components["schemas"]["TipoAtivo"] | null;
        };
        /** AtualizarCategoriaEntrada */
        AtualizarCategoriaEntrada: {
            /** Ativa */
            ativa?: boolean | null;
            /** Investimento */
            investimento?: boolean | null;
            /** Nome */
            nome?: string | null;
        };
        /** AtualizarEuEntrada */
        AtualizarEuEntrada: {
            /** Nome */
            nome: string;
        };
        /** AtualizarFonteEntrada */
        AtualizarFonteEntrada: {
            /** Ativa */
            ativa?: boolean | null;
            /** Nome */
            nome?: string | null;
            /** Url */
            url?: string | null;
        };
        /** Body_importar_api_v1_importacoes_post */
        Body_importar_api_v1_importacoes_post: {
            /**
             * Arquivo
             * @description extrato .ofx ou .csv (max. 5 MB)
             */
            arquivo: string;
            /**
             * Conta Apelido
             * @description apelido da conta (obrigatorio p/ CSV)
             */
            conta_apelido?: string | null;
            /**
             * Perfil
             * @description nome do perfil CSV (obrigatorio p/ CSV)
             */
            perfil?: string | null;
        };
        /**
         * BriefingDto
         * @description Resumo do dia. Os fatos usados ficam guardados no banco (auditoria), fora da API.
         */
        BriefingDto: {
            /**
             * Gerado Em
             * Format: date-time
             */
            gerado_em: string;
            /** Id */
            id: number;
            origem: components["schemas"]["OrigemBriefing"];
            /** Texto */
            texto: string;
        };
        /** CategoriaDto */
        CategoriaDto: {
            /** Ativa */
            ativa: boolean;
            /** Id */
            id: number;
            /** Investimento */
            investimento: boolean;
            /** Nome */
            nome: string;
            /** Padrao */
            padrao: boolean;
            /** Protegida */
            protegida: boolean;
            tipo: components["schemas"]["TipoCategoria"];
        };
        /**
         * CelulaAnaliseDto
         * @description Total do mes na categoria (orientacao do `tipo`, como `/resumo`); so nao vazias.
         */
        CelulaAnaliseDto: {
            /** Categoria Id */
            categoria_id: number | null;
            /** Mes */
            mes: string;
            /** Quantidade */
            quantidade: number;
            tipo: components["schemas"]["TipoCategoria"];
            /** Total Centavos */
            total_centavos: number;
        };
        /**
         * CodigoCriadoDto
         * @description Convite ou redefinicao recem-gerado: o codigo so aparece NESTA resposta.
         */
        CodigoCriadoDto: {
            /**
             * Codigo
             * @description Codigo de uso unico, formato XXXX-XXXX-XXXX
             */
            codigo: string;
            /**
             * Expira Em
             * Format: date-time
             */
            expira_em: string;
            /** Id */
            id: number;
            /**
             * Link
             * @description Link com o codigo no fragmento (#), que nao vai ao servidor
             */
            link: string;
        };
        /**
         * ComparativoDto
         * @description Totais do periodo anterior (mesmo numero de dias; meses cheios deslocam por meses).
         */
        ComparativoDto: {
            /**
             * Ate
             * Format: date
             */
            ate: string;
            /**
             * De
             * Format: date
             */
            de: string;
            /** Entradas */
            entradas: number;
            investido: components["schemas"]["InvestidoDto"];
            /** Saidas */
            saidas: number;
            /** Saldo */
            saldo: number;
        };
        /** ContaDto */
        ContaDto: {
            /** Apelido */
            apelido: string | null;
            /** Banco */
            banco: string;
            /** Id */
            id: number;
            /** Numero Mascarado */
            numero_mascarado: string | null;
        };
        /**
         * ConviteDto
         * @description Convite pendente (sem o codigo).
         */
        ConviteDto: {
            /**
             * Criado Em
             * Format: date-time
             */
            criado_em: string;
            /**
             * Expira Em
             * Format: date-time
             */
            expira_em: string;
            /** Id */
            id: number;
        };
        /** CorrecaoDto */
        CorrecaoDto: {
            /** Motivo */
            motivo?: string | null;
            /** Reaplicadas */
            reaplicadas: number;
            /** Regra Criada */
            regra_criada: boolean;
            transacao: components["schemas"]["TransacaoDto"];
        };
        /** CorrecaoEntrada */
        CorrecaoEntrada: {
            /** Categoria Id */
            categoria_id: number;
            /**
             * Criar Regra
             * @default true
             */
            criar_regra?: boolean;
        };
        /**
         * EscopoAtivo
         * @enum {string}
         */
        EscopoAtivo: "casa" | "pessoal";
        /**
         * Estado
         * @enum {string}
         */
        Estado: "sem_categoria" | "na_fila" | "classificada" | "pendente_revisao";
        /** EstadoAcessoDto */
        EstadoAcessoDto: {
            /**
             * Configurado
             * @description False enquanto o primeiro admin nao foi criado
             */
            configurado: boolean;
        };
        /** FonteNoticiaDto */
        FonteNoticiaDto: {
            /** Ativa */
            ativa: boolean;
            /** Id */
            id: number;
            /** Nome */
            nome: string;
            /** Url */
            url: string;
        };
        /**
         * Grandeza
         * @description O que a serie mede: `taxa` em taxa_e4 (% x 10^4) ou `valor` em valor_e4 (x 10^4).
         * @enum {string}
         */
        Grandeza: "taxa" | "valor";
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** ImportacaoDto */
        ImportacaoDto: {
            /** Classificadas Por Regra */
            classificadas_por_regra: number;
            /** Conta Id */
            conta_id: number;
            /**
             * Criada Em
             * Format: date-time
             */
            criada_em: string;
            /** Duplicadas */
            duplicadas: number;
            /** Enfileiradas */
            enfileiradas: number;
            /**
             * Formato
             * @enum {string}
             */
            formato: "ofx" | "csv";
            /** Id */
            id: number;
            /** Novas */
            novas: number;
            /** Possiveis Duplicatas */
            possiveis_duplicatas: number;
            /** Total */
            total: number;
        };
        /**
         * IndicadorDto
         * @description Indicador do BCB. `grandeza=taxa`: `taxa_e4` e o ultimo publicado (Selic/CDI em % a.a.;
         *     IPCA em % no mes) e `valor_e4` e null. `grandeza=valor` (PTAX, R$ por US$): o contrario.
         *     `acumulado_12m_e4`: CDI e IPCA acumulados em 12 meses (demais: null).
         */
        IndicadorDto: {
            /** Acumulado 12M E4 */
            acumulado_12m_e4: number | null;
            /** Codigo */
            codigo: string;
            /** Data Referencia */
            data_referencia: string | null;
            /**
             * Estado
             * @enum {string}
             */
            estado: "ok" | "desatualizado" | "sem_dados";
            grandeza: components["schemas"]["Grandeza"];
            /** Nome */
            nome: string;
            periodicidade: components["schemas"]["Periodicidade"];
            /** Taxa E4 */
            taxa_e4: number | null;
            /** Valor E4 */
            valor_e4: number | null;
        };
        /**
         * InsightDto
         * @description Insight tipado: so `tipo` + numeros (sem texto livre). `descricao`/`itens` repetem
         *     descricoes que o app ja mostra nas transacoes.
         */
        InsightDto: {
            /** Categoria Id */
            categoria_id?: number | null;
            /** Descricao */
            descricao?: string | null;
            /** Itens */
            itens?: components["schemas"]["ItemGastoDto"][] | null;
            /** Referencia Centavos */
            referencia_centavos?: number | null;
            /**
             * Tipo
             * @enum {string}
             */
            tipo: "categoria_acima_media" | "categoria_abaixo_media" | "maiores_gastos" | "recorrente" | "meta_estourada" | "meta_em_atencao";
            /** Transacao Ids */
            transacao_ids?: number[] | null;
            /** Valor Centavos */
            valor_centavos?: number | null;
            /** Variacao */
            variacao?: string | null;
        };
        /** InvestidoDto */
        InvestidoDto: {
            /** Aplicado */
            aplicado: number;
            /** Liquido */
            liquido: number;
            /** Resgatado */
            resgatado: number;
        };
        /** ItemGastoDto */
        ItemGastoDto: {
            /** Categoria Id */
            categoria_id: number | null;
            /**
             * Data
             * Format: date
             */
            data: string;
            /** Descricao */
            descricao: string;
            /** Transacao Id */
            transacao_id: number;
            /** Valor Centavos */
            valor_centavos: number;
        };
        /** ItemValidacao */
        ItemValidacao: {
            /** Loc */
            loc: (string | number)[];
            /** Type */
            type: string;
        };
        /** LoginEntrada */
        LoginEntrada: {
            /** Login */
            login: string;
            /** Senha */
            senha: string;
        };
        /** MercadoDto */
        MercadoDto: {
            /** Ativos */
            ativos: components["schemas"]["AtivoMercadoDto"][];
            /** Indicadores */
            indicadores: components["schemas"]["IndicadorDto"][];
            /** Ultima Coleta */
            ultima_coleta: string | null;
        };
        /** MesAnaliseDto */
        MesAnaliseDto: {
            /** Entradas */
            entradas: number;
            /** Investido Liquido */
            investido_liquido: number;
            /** Mes */
            mes: string;
            /** Neutras */
            neutras: number;
            /** Parcial */
            parcial: boolean;
            /** Quantidade */
            quantidade: number;
            /** Saidas */
            saidas: number;
            /** Saldo */
            saldo: number;
            /** Sem Extrato */
            sem_extrato: boolean;
        };
        /**
         * MesDto
         * @description Mes com transacoes (`GET /meses`). Totais em centavos, iguais aos de `/resumo`.
         */
        MesDto: {
            /** Entradas */
            entradas: number;
            /** Mes */
            mes: string;
            /** No Vermelho */
            no_vermelho: boolean;
            /**
             * Primeira Data
             * Format: date
             */
            primeira_data: string;
            /** Quantidade */
            quantidade: number;
            /** Saidas */
            saidas: number;
            /** Saldo Mes */
            saldo_mes: number;
            /**
             * Ultima Data
             * Format: date
             */
            ultima_data: string;
        };
        /** NoticiaDto */
        NoticiaDto: {
            /** Fonte Id */
            fonte_id: number;
            /** Fonte Nome */
            fonte_nome: string;
            /** Id */
            id: number;
            /** Link */
            link: string;
            /**
             * Publicada Em
             * Format: date-time
             */
            publicada_em: string;
            /** Titulo */
            titulo: string;
        };
        /** NovaCategoriaEntrada */
        NovaCategoriaEntrada: {
            /** Nome */
            nome: string;
            tipo: components["schemas"]["TipoCategoria"];
        };
        /** NovaFonteEntrada */
        NovaFonteEntrada: {
            /** Nome */
            nome: string;
            /** Url */
            url: string;
        };
        /** NovoAtivoEntrada */
        NovoAtivoEntrada: {
            /** Codigo */
            codigo: string;
            /**
             * @description `pessoal` (padrao) ou `casa` (so o admin; senao 403 `so_admin`)
             * @default pessoal
             */
            escopo?: components["schemas"]["EscopoAtivo"];
            /** Nome */
            nome: string;
            tipo: components["schemas"]["TipoAtivo"];
        };
        /** OrcamentoAnaliseDto */
        OrcamentoAnaliseDto: {
            /** Categoria Id */
            categoria_id: number;
            /** Gasto */
            gasto: number;
            /** Limite Periodo */
            limite_periodo: number;
            /** Percentual */
            percentual: string | null;
            /** Restante Centavos */
            restante_centavos: number;
            /**
             * Situacao
             * @enum {string}
             */
            situacao: "ok" | "atencao" | "estourou";
        };
        /** OrcamentoDto */
        OrcamentoDto: {
            /** Categoria Id */
            categoria_id: number;
            /** Limite Centavos */
            limite_centavos: number;
        };
        /** OrcamentoEntrada */
        OrcamentoEntrada: {
            /** Limite Centavos */
            limite_centavos: number;
        };
        /**
         * Origem
         * @enum {string}
         */
        Origem: "regra" | "ia" | "usuario";
        /**
         * OrigemBriefing
         * @enum {string}
         */
        OrigemBriefing: "ia" | "deterministico";
        /** PaginaTransacoesDto */
        PaginaTransacoesDto: {
            /** Itens */
            itens: components["schemas"]["TransacaoDto"][];
            /** Pagina */
            pagina: number;
            /** Por Pagina */
            por_pagina: number;
            /** Total */
            total: number;
        };
        /**
         * PerfisDto
         * @description Somente os nomes dos perfis CSV (nunca conteudo nem caminho).
         */
        PerfisDto: {
            /** Nomes */
            nomes: string[];
        };
        /**
         * Periodicidade
         * @enum {string}
         */
        Periodicidade: "diaria" | "mensal";
        /** PessoaDto */
        PessoaDto: {
            /**
             * Criado Em
             * Format: date-time
             */
            criado_em: string;
            /**
             * Estado
             * @enum {string}
             */
            estado: "pendente" | "ativo" | "desativado";
            /** Id */
            id: number;
            /** Login */
            login: string;
            /** Nome */
            nome: string | null;
            /**
             * Papel
             * @enum {string}
             */
            papel: "admin" | "membro";
            /**
             * Ultimo Acesso Dia
             * @description Dia (UTC) do ultimo uso de sessao
             */
            ultimo_acesso_dia: string | null;
        };
        /** PontoDto */
        PontoDto: {
            /**
             * Data
             * Format: date
             */
            data: string;
            /** Valor E4 */
            valor_e4: number;
        };
        /** PrimeiroAdminEntrada */
        PrimeiroAdminEntrada: {
            /** Login */
            login: string;
            /** Nome */
            nome: string;
            /** Senha */
            senha: string;
        };
        /**
         * Problema
         * @description Corpo de erro RFC 7807 (campos extras opcionais conforme o problema).
         */
        Problema: {
            /** Coluna */
            coluna?: string | null;
            /** Detail */
            detail: string;
            /** Em Uso */
            em_uso?: number | null;
            /** Erros */
            erros?: components["schemas"]["ItemValidacao"][] | null;
            /** Linha */
            linha?: number | null;
            /** Motivo */
            motivo?: string | null;
            /** Status */
            status: number;
            /** Title */
            title: string;
            /** Type */
            type: string;
        };
        /**
         * RecorrentesDto
         * @description Resumo dos gastos recorrentes detectados (soma calculada no dominio).
         */
        RecorrentesDto: {
            /** Quantidade */
            quantidade: number;
            /** Total Mensal Centavos */
            total_mensal_centavos: number;
        };
        /** RegraDto */
        RegraDto: {
            /** Ativa */
            ativa: boolean;
            /** Categoria Id */
            categoria_id: number;
            /** Id */
            id: number;
            /** Padrao */
            padrao: string;
            sinal: components["schemas"]["Sinal"];
        };
        /** RegraEntrada */
        RegraEntrada: {
            /** Ativa */
            ativa: boolean;
        };
        /** ReprocessarDto */
        ReprocessarDto: {
            /** Enfileiradas */
            enfileiradas: number;
        };
        /** ResumoCategoriaDto */
        ResumoCategoriaDto: {
            /** Categoria Id */
            categoria_id: number;
            /** Nome */
            nome: string;
            /** Percentual */
            percentual: string | null;
            /** Quantidade */
            quantidade: number;
            tipo: components["schemas"]["TipoCategoria"];
            /** Total Centavos */
            total_centavos: number;
        };
        /**
         * ResumoDto
         * @description RF-08. Todos os valores em centavos; `percentual` como decimal exato (texto).
         */
        ResumoDto: {
            /** Entradas */
            entradas: number;
            /** Mes */
            mes: string;
            /** Neutras */
            neutras: number;
            /** No Vermelho */
            no_vermelho: boolean;
            /** Por Categoria */
            por_categoria: components["schemas"]["ResumoCategoriaDto"][];
            /** Possiveis Duplicatas */
            possiveis_duplicatas: number;
            /** Saidas */
            saidas: number;
            /** Saldo Mes */
            saldo_mes: number;
            /** Saldos Informados */
            saldos_informados: components["schemas"]["SaldoInformadoDto"][];
            sem_categoria: components["schemas"]["SemCategoriaDto"];
        };
        /** ResumoImportacaoDto */
        ResumoImportacaoDto: {
            /** Classificadas Por Regra */
            classificadas_por_regra: number;
            /** Conta Id */
            conta_id: number;
            /** Duplicadas */
            duplicadas: number;
            /** Enfileiradas */
            enfileiradas: number;
            /**
             * Formato
             * @enum {string}
             */
            formato: "ofx" | "csv";
            /** Id */
            id: number;
            /** Ja Importado */
            ja_importado: boolean;
            /** Novas */
            novas: number;
            /** Possiveis Duplicatas */
            possiveis_duplicatas: number;
            /** Total */
            total: number;
        };
        /** SaldoInformadoDto */
        SaldoInformadoDto: {
            /** Apelido */
            apelido: string | null;
            /** Conta Id */
            conta_id: number;
            /** Data */
            data: string | null;
            /** Valor Centavos */
            valor_centavos: number | null;
        };
        /** SaudeDto */
        SaudeDto: {
            /**
             * Banco
             * @enum {string}
             */
            banco: "ok" | "erro";
            /**
             * Ia
             * @enum {string}
             */
            ia: "online" | "offline";
            /** Tarefas Pendentes */
            tarefas_pendentes: number;
        };
        /** SemCategoriaDto */
        SemCategoriaDto: {
            /** Entradas */
            entradas: number;
            /** Quantidade */
            quantidade: number;
            /** Saidas */
            saidas: number;
        };
        /**
         * SerieAtivoDto
         * @description Pontos em base 100 (`valor_e4`: 1000000 = 100). Lista vazia = sem dados.
         */
        SerieAtivoDto: {
            /** Codigo */
            codigo: string;
            /** Nome */
            nome: string | null;
            /** Pontos */
            pontos: components["schemas"]["PontoDto"][];
        };
        /** SerieMercadoDto */
        SerieMercadoDto: {
            /** Cdi */
            cdi: components["schemas"]["PontoDto"][];
            /**
             * Inicio
             * Format: date
             */
            inicio: string;
            /**
             * Periodo
             * @enum {string}
             */
            periodo: "1m" | "6m" | "1a" | "5a";
            /** Series */
            series: components["schemas"]["SerieAtivoDto"][];
        };
        /**
         * Sinal
         * @enum {string}
         */
        Sinal: "debito" | "credito";
        /**
         * SituacaoAtivo
         * @enum {string}
         */
        SituacaoAtivo: "ok" | "indisponivel" | "nao_encontrado";
        /**
         * StatusTarefa
         * @enum {string}
         */
        StatusTarefa: "pendente" | "processando" | "concluida" | "falhou";
        /**
         * TarefaDto
         * @description Sem dados financeiros: `itens` e so a quantidade de transacoes do lote.
         *     `criada_em` (UTC) permite medir ha quanto tempo a tarefa espera na fila.
         */
        TarefaDto: {
            /**
             * Criada Em
             * Format: date-time
             */
            criada_em: string;
            /** Erro */
            erro: string | null;
            /** Id */
            id: number;
            /** Itens */
            itens: number;
            status: components["schemas"]["StatusTarefa"];
            /** Tentativas */
            tentativas: number;
            /** Tipo */
            tipo: string;
        };
        /** TarefaEnfileiradaDto */
        TarefaEnfileiradaDto: {
            /** Tarefa Id */
            tarefa_id: number;
        };
        /**
         * TipoAtivo
         * @enum {string}
         */
        TipoAtivo: "indice" | "acao" | "fii" | "etf" | "moeda" | "commodity";
        /**
         * TipoCategoria
         * @enum {string}
         */
        TipoCategoria: "saida" | "entrada" | "neutra";
        /** TotaisAnaliseDto */
        TotaisAnaliseDto: {
            /** Entradas */
            entradas: number;
            investido: components["schemas"]["InvestidoDto"];
            /** Saidas */
            saidas: number;
            /** Saldo */
            saldo: number;
        };
        /** TransacaoDto */
        TransacaoDto: {
            /** Categoria Id */
            categoria_id: number | null;
            /** Confianca */
            confianca: number | null;
            /** Conta Id */
            conta_id: number;
            /**
             * Data
             * Format: date
             */
            data: string;
            /** Descricao */
            descricao: string;
            estado: components["schemas"]["Estado"];
            /**
             * Formato
             * @enum {string}
             */
            formato: "ofx" | "csv";
            /** Id */
            id: number;
            /** Importacao Id */
            importacao_id: number;
            origem: components["schemas"]["Origem"] | null;
            /** Possivel Duplicata */
            possivel_duplicata: boolean;
            sinal: components["schemas"]["Sinal"];
            /** Sugestao Categoria Id */
            sugestao_categoria_id: number | null;
            /** Valor Centavos */
            valor_centavos: number;
        };
        /** TrocarSenhaEntrada */
        TrocarSenhaEntrada: {
            /** Nova Senha */
            nova_senha: string;
            /** Senha Atual */
            senha_atual: string;
        };
        /** UsarRedefinicaoEntrada */
        UsarRedefinicaoEntrada: {
            /** Codigo */
            codigo: string;
            /** Nova Senha */
            nova_senha: string;
        };
        /** UsuarioAtualDto */
        UsuarioAtualDto: {
            /** Id */
            id: number;
            /** Login */
            login: string;
            /** Nome */
            nome: string | null;
            /**
             * Papel
             * @enum {string}
             */
            papel: "admin" | "membro";
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    estado_api_v1_acesso_estado_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EstadoAcessoDto"];
                };
            };
        };
    };
    primeiro_admin_api_v1_acesso_primeiro_admin_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PrimeiroAdminEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    analise_api_v1_analise_get: {
        parameters: {
            query: {
                /** @description AAAA-MM-DD, inclusivo; ate 731 dias apos `de` */
                ate: string;
                /** @description AAAA-MM-DD, inclusivo */
                de: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnaliseDto"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    briefing_api_v1_briefing_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BriefingDto"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_api_v1_categorias_get: {
        parameters: {
            query?: {
                incluir_inativas?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoriaDto"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    criar_api_v1_categorias_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NovaCategoriaEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoriaDto"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    excluir_api_v1_categorias__categoria_id__delete: {
        parameters: {
            query?: {
                mover_para?: number | null;
            };
            header?: never;
            path: {
                categoria_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    atualizar_api_v1_categorias__categoria_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                categoria_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AtualizarCategoriaEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoriaDto"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    reprocessar_classificacao_api_v1_classificacao_reprocessar_post: {
        parameters: {
            query?: {
                incluir_revisao?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReprocessarDto"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    listar_contas_api_v1_contas_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ContaDto"][];
                };
            };
        };
    };
    convites_api_v1_convites_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConviteDto"][];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    criar_convite_api_v1_convites_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CodigoCriadoDto"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    revogar_api_v1_convites__convite_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                convite_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    aceitar_api_v1_convites_aceitar_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AceitarConviteEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad Request */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Too Many Requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    eu_api_v1_eu_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsuarioAtualDto"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    atualizar_eu_api_v1_eu_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AtualizarEuEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsuarioAtualDto"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    sair_de_todas_api_v1_eu_sair_de_todos_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    trocar_minha_senha_api_v1_eu_senha_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TrocarSenhaEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad Request */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Too Many Requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_api_v1_importacoes_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportacaoDto"][];
                };
            };
        };
    };
    importar_api_v1_importacoes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_importar_api_v1_importacoes_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumoImportacaoDto"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Content Too Large */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unsupported Media Type */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    desfazer_api_v1_importacoes__importacao_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                importacao_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    mercado_api_v1_mercado_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MercadoDto"];
                };
            };
        };
    };
    listar_ativos_api_v1_mercado_ativos_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AtivoDto"][];
                };
            };
        };
    };
    criar_ativo_api_v1_mercado_ativos_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NovoAtivoEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AtivoDto"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    remover_ativo_api_v1_mercado_ativos__ativo_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ativo_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    atualizar_ativo_api_v1_mercado_ativos__ativo_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ativo_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AtualizarAtivoEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AtivoDto"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    atualizar_api_v1_mercado_atualizar_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TarefaEnfileiradaDto"];
                };
            };
        };
    };
    serie_api_v1_mercado_serie_get: {
        parameters: {
            query?: {
                /** @description tickers (repetir o parametro); sem nenhum: os ativos da casa e os da lista pessoal */
                codigos?: string[] | null;
                periodo?: "1m" | "6m" | "1a" | "5a";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SerieMercadoDto"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    meses_api_v1_meses_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MesDto"][];
                };
            };
        };
    };
    noticias_api_v1_noticias_get: {
        parameters: {
            query?: {
                limite?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NoticiaDto"][];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_fontes_api_v1_noticias_fontes_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FonteNoticiaDto"][];
                };
            };
        };
    };
    criar_fonte_api_v1_noticias_fontes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NovaFonteEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FonteNoticiaDto"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    remover_fonte_api_v1_noticias_fontes__fonte_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fonte_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    atualizar_fonte_api_v1_noticias_fontes__fonte_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                fonte_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AtualizarFonteEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FonteNoticiaDto"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_api_v1_orcamentos_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrcamentoDto"][];
                };
            };
        };
    };
    definir_api_v1_orcamentos__categoria_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                categoria_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OrcamentoEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrcamentoDto"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    remover_api_v1_orcamentos__categoria_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                categoria_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    perfis_api_v1_perfis_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PerfisDto"];
                };
            };
        };
    };
    usar_codigo_redefinicao_api_v1_redefinicoes_usar_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UsarRedefinicaoEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad Request */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Too Many Requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_regras_api_v1_regras_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegraDto"][];
                };
            };
        };
    };
    excluir_regra_api_v1_regras__regra_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                regra_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    atualizar_regra_api_v1_regras__regra_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                regra_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegraEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegraDto"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    resumo_api_v1_resumo_get: {
        parameters: {
            query: {
                /** @description mes no formato AAAA-MM */
                mes: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumoDto"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    saude_api_v1_saude_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaudeDto"];
                };
            };
        };
    };
    abrir_sessao_api_v1_sessao_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
            /** @description Too Many Requests */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    encerrar_sessao_api_v1_sessao_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    listar_tarefas_api_v1_tarefas_get: {
        parameters: {
            query?: {
                status?: components["schemas"]["StatusTarefa"] | null;
                /** @description Filtra pelo tipo (ex.: coletar_mercado) */
                tipo?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TarefaDto"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    listar_transacoes_api_v1_transacoes_get: {
        parameters: {
            query?: {
                /** @description AAAA-MM-DD inclusivo; sem `mes` */
                ate?: string | null;
                busca?: string | null;
                categoria_id?: number | null;
                /** @description AAAA-MM-DD inclusivo; sem `mes` */
                de?: string | null;
                estado?: components["schemas"]["Estado"] | null;
                /** @description AAAA-MM */
                mes?: string | null;
                pagina?: number;
                por_pagina?: number;
                /** @description true: so as marcadas como possivel duplicata; false: so as demais */
                possivel_duplicata?: boolean | null;
                sinal?: components["schemas"]["Sinal"] | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaTransacoesDto"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    corrigir_api_v1_transacoes__transacao_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                transacao_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorrecaoEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorrecaoDto"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Unprocessable Content */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    usuarios_api_v1_usuarios_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PessoaDto"][];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
        };
    };
    alterar_usuario_api_v1_usuarios__usuario_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                usuario_id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AlterarPessoaEntrada"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PessoaDto"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    criar_redefinicao_api_v1_usuarios__usuario_id__redefinicao_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                usuario_id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CodigoCriadoDto"];
                };
            };
            /** @description Unauthorized */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Forbidden */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Not Found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Problema"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}
