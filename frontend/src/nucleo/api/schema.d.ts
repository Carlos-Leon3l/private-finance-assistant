/**
 * ARQUIVO GERADO por `npm run gerar:api` a partir de openapi.json. Nao edite a mao.
 */

export interface paths {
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
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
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
        /** AtualizarCategoriaEntrada */
        AtualizarCategoriaEntrada: {
            /** Ativa */
            ativa?: boolean | null;
            /** Investimento */
            investimento?: boolean | null;
            /** Nome */
            nome?: string | null;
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
         * Estado
         * @enum {string}
         */
        Estado: "sem_categoria" | "na_fila" | "classificada" | "pendente_revisao";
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
        /** NovaCategoriaEntrada */
        NovaCategoriaEntrada: {
            /** Nome */
            nome: string;
            tipo: components["schemas"]["TipoCategoria"];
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
         * Sinal
         * @enum {string}
         */
        Sinal: "debito" | "credito";
        /**
         * StatusTarefa
         * @enum {string}
         */
        StatusTarefa: "pendente" | "processando" | "concluida" | "falhou";
        /**
         * TarefaDto
         * @description Sem dados financeiros: `itens` e so a quantidade de transacoes do lote.
         */
        TarefaDto: {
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
    listar_tarefas_api_v1_tarefas_get: {
        parameters: {
            query?: {
                status?: components["schemas"]["StatusTarefa"] | null;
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
}
