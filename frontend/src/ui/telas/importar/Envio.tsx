import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { ehErroApi, type ResumoImportacao } from "../../../nucleo";
import {
  type ErrosFormulario,
  EXTENSOES_ACEITAS,
  type FormatoExtrato,
  formatarTamanho,
  mensagemErroImportacao,
  TAMANHO_MAXIMO_APELIDO,
  temErros,
  validarArquivo,
  validarFormulario,
} from "../../../nucleo/dominio/importacao";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, Seletor } from "../../componentes/Campo";
import { Cartao } from "../../componentes/Cartao";
import { Icone } from "../../componentes/Icone";
import { useContas, useImportar, usePerfis } from "../../hooks";
import estilos from "./Importar.module.css";

export interface ControleEnvio {
  /** Abre o seletor de arquivo (ex.: CTA do historico vazio). */
  escolherArquivo(): void;
}

export interface PropsEnvio {
  /** `enviadoEm`: `Date.now()` do inicio do envio (para saber se a fila ja foi relida). */
  readonly onImportado: (resumo: ResumoImportacao, enviadoEm: number) => void;
}

interface Escolhido {
  /** So em memoria (estado do componente): nunca vai para storage. */
  readonly arquivo: File;
  readonly formato: FormatoExtrato;
}

/**
 * Envio do extrato: botao grande + arrastar e soltar, validacao no cliente, perfil e apelido
 * para CSV. O envio e cancelado ao sair da tela (AbortController) e o botao fica desabilitado
 * durante o envio e sem rede.
 */
export const Envio = forwardRef<ControleEnvio, PropsEnvio>(function Envio({ onImportado }, ref) {
  const importar = useImportar();
  const perfis = usePerfis();
  const contas = useContas();
  const offline = useOffline();

  const entrada = useRef<HTMLInputElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const controle = useRef<AbortController | null>(null);
  const idBotaoArquivo = useId();
  const idErroArquivo = useId();
  const idSugestoes = useId();

  const [escolhido, setEscolhido] = useState<Escolhido | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | undefined>(undefined);
  const [perfil, setPerfil] = useState("");
  const [apelido, setApelido] = useState("");
  const [erros, setErros] = useState<ErrosFormulario>({});
  const [erroGeral, setErroGeral] = useState<string | undefined>(undefined);
  const [cancelado, setCancelado] = useState(false);
  const [arrastando, setArrastando] = useState(false);

  const enviando = importar.isPending;
  const nomesPerfis = perfis.data?.nomes ?? [];
  const perfisIndisponiveis: "carregando" | "erro" | "vazio" | null = perfis.isPending
    ? "carregando"
    : perfis.isError
      ? "erro"
      : nomesPerfis.length === 0
        ? "vazio"
        : null;

  // Sair da tela cancela o envio em andamento.
  useEffect(() => () => controle.current?.abort(), []);

  // Soltar o arquivo fora da zona nao deve abrir o extrato na aba (o navegador faria isso).
  useEffect(() => {
    const bloquear = (evento: globalThis.DragEvent) => evento.preventDefault();
    window.addEventListener("dragover", bloquear);
    window.addEventListener("drop", bloquear);
    return () => {
      window.removeEventListener("dragover", bloquear);
      window.removeEventListener("drop", bloquear);
    };
  }, []);

  // Botao nao repassa ref: o foco usa o id.
  const focarBotaoArquivo = () => document.getElementById(idBotaoArquivo)?.focus();

  useImperativeHandle(ref, () => ({
    escolherArquivo: () => {
      focarBotaoArquivo();
      entrada.current?.click();
    },
  }));

  function escolher(arquivo: File | undefined) {
    setErroGeral(undefined);
    setCancelado(false);
    if (arquivo === undefined) {
      return;
    }
    const validacao = validarArquivo({ nome: arquivo.name, tamanho: arquivo.size });
    if (!validacao.ok) {
      setEscolhido(null);
      setErroArquivo(validacao.erro);
      return;
    }
    setEscolhido({ arquivo, formato: validacao.formato });
    setErroArquivo(undefined);
    setErros({});
  }

  function aoMudarArquivo(evento: ChangeEvent<HTMLInputElement>) {
    escolher(evento.target.files?.[0]);
    // Permite escolher o mesmo arquivo de novo e nao deixa referencia no input.
    evento.target.value = "";
  }

  function aoArrastar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    if (!enviando) {
      evento.dataTransfer.dropEffect = "copy";
      setArrastando(true);
    }
  }

  function aoSoltar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    setArrastando(false);
    if (!enviando) {
      escolher(evento.dataTransfer.files[0]);
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || offline) {
      return;
    }
    setErroGeral(undefined);
    setCancelado(false);
    if (escolhido === null) {
      setErroArquivo((atual) => atual ?? "Escolha um extrato .ofx ou .csv para importar.");
      focarBotaoArquivo();
      return;
    }
    const novosErros = validarFormulario({ formato: escolhido.formato, perfil, apelido });
    setErros(novosErros);
    if (temErros(novosErros)) {
      // Com os perfis indisponiveis o select esta desabilitado: foca a saida (tentar de novo
      // ou a mensagem), nao o controle morto.
      const seletorPerfil =
        perfisIndisponiveis === "erro"
          ? "[data-campo='retentar-perfis']"
          : perfisIndisponiveis === null
            ? "[data-campo='perfil']"
            : "[data-campo='aviso-perfis']";
      const campo = formulario.current?.querySelector<HTMLElement>(
        novosErros.perfil === undefined ? "[data-campo='apelido']" : seletorPerfil,
      );
      campo?.focus();
      return;
    }
    controle.current?.abort();
    const atual = new AbortController();
    controle.current = atual;
    const ehCsv = escolhido.formato === "csv";
    const enviadoEm = Date.now();
    importar.mutate(
      {
        entrada: {
          arquivo: escolhido.arquivo,
          ...(ehCsv ? { perfil: perfil.trim() } : {}),
          ...(apelido.trim() === "" ? {} : { conta_apelido: apelido.trim() }),
        },
        signal: atual.signal,
      },
      {
        onSuccess: (resumo) => {
          setEscolhido(null);
          setPerfil("");
          setApelido("");
          onImportado(resumo, enviadoEm);
        },
        onError: (erro) => {
          if (ehErroApi(erro) && erro.codigo === "cancelado") {
            setCancelado(true);
            return;
          }
          const { mensagem, campo } = ehErroApi(erro)
            ? mensagemErroImportacao(erro)
            : { mensagem: "Não foi possível importar. Tente de novo.", campo: undefined };
          if (campo === "arquivo") {
            setErroArquivo(mensagem);
          } else if (campo === "perfil") {
            setErros({ perfil: mensagem });
          } else if (campo === "apelido") {
            setErros({ apelido: mensagem });
          } else {
            setErroGeral(mensagem);
          }
        },
        onSettled: () => {
          if (controle.current === atual) {
            controle.current = null;
          }
        },
      },
    );
  }

  const ehCsv = escolhido?.formato === "csv";
  const apelidos = [
    ...new Set(
      (contas.data ?? []).map((c) => c.apelido?.trim() ?? "").filter((a): a is string => a !== ""),
    ),
  ];

  let opcoesPerfil = [{ valor: "", rotulo: "Escolha um perfil" }];
  let erroPerfil = erros.perfil;
  // Mensagem propria (focavel) quando nao ha perfil para escolher.
  let avisoPerfis: string | undefined;
  if (perfisIndisponiveis === "carregando") {
    opcoesPerfil = [{ valor: "", rotulo: "Carregando perfis…" }];
    if (erros.perfil !== undefined) {
      erroPerfil = undefined;
      avisoPerfis = "Aguarde: os perfis ainda estão carregando.";
    }
  } else if (perfisIndisponiveis === "erro") {
    erroPerfil = "Não consegui carregar os perfis. Tente de novo.";
  } else if (perfisIndisponiveis === "vazio") {
    erroPerfil = undefined;
    avisoPerfis = "Nenhum perfil de CSV foi configurado no assistente. Prefira o extrato em OFX.";
  } else {
    opcoesPerfil = [...opcoesPerfil, ...nomesPerfis.map((n) => ({ valor: n, rotulo: n }))];
  }

  return (
    <Cartao titulo="Enviar extrato">
      <form
        ref={formulario}
        className={estilos.formulario}
        onSubmit={enviar}
        noValidate
        aria-busy={enviando}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrastar e soltar e so um atalho de mouse; teclado e toque usam o botao "Escolher arquivo". */}
        <div
          className={estilos.zona}
          data-arrastando={arrastando ? "sim" : undefined}
          data-invalida={erroArquivo === undefined ? undefined : "sim"}
          onDragEnter={aoArrastar}
          onDragOver={aoArrastar}
          onDragLeave={() => setArrastando(false)}
          onDrop={aoSoltar}
        >
          <span className={estilos.iconeZona}>
            <Icone nome="importar" tamanho={28} />
          </span>
          <input
            ref={entrada}
            type="file"
            accept={EXTENSOES_ACEITAS}
            hidden
            tabIndex={-1}
            aria-label="Arquivo do extrato"
            onChange={aoMudarArquivo}
            data-testid="entrada-arquivo"
          />
          <Botao
            id={idBotaoArquivo}
            variante={escolhido === null ? "primario" : "secundario"}
            className={estilos.botaoArquivo}
            disabled={enviando}
            aria-describedby={erroArquivo === undefined ? undefined : idErroArquivo}
            aria-invalid={erroArquivo === undefined ? undefined : true}
            onClick={() => entrada.current?.click()}
          >
            {escolhido === null ? "Escolher arquivo" : "Trocar arquivo"}
          </Botao>
          <p className={estilos.dicaZona}>
            Extrato <strong>.ofx</strong> ou <strong>.csv</strong> de até 5 MB
            <span className={estilos.soMouse}> · ou arraste o arquivo para cá</span>.
          </p>

          {escolhido === null ? null : (
            <div className={estilos.escolhido}>
              <Icone nome="check" tamanho={20} />
              <div className={estilos.escolhidoTexto}>
                <span className={estilos.nomeArquivo} title={escolhido.arquivo.name}>
                  {escolhido.arquivo.name}
                </span>
                <span className={estilos.meta}>
                  {escolhido.formato.toUpperCase()} · {formatarTamanho(escolhido.arquivo.size)}
                </span>
              </div>
            </div>
          )}

          {erroArquivo === undefined ? null : (
            <p id={idErroArquivo} className={estilos.erroCampo} role="alert">
              <Icone nome="alerta" tamanho={16} />
              {erroArquivo}
            </p>
          )}
        </div>

        {ehCsv ? (
          <fieldset className={estilos.camposCsv} disabled={enviando}>
            <legend className="visualmente-oculto">Como ler este CSV</legend>
            <div>
              <Seletor
                rotulo="Perfil do banco"
                dica="Diz como ler as colunas do CSV."
                erro={erroPerfil}
                opcoes={opcoesPerfil}
                value={perfil}
                disabled={perfisIndisponiveis !== null}
                onChange={(e) => {
                  setPerfil(e.target.value);
                  setErros(({ perfil: _, ...resto }) => resto);
                }}
                data-campo="perfil"
                required
              />
              {avisoPerfis === undefined ? null : (
                <p className={estilos.erroCampo} tabIndex={-1} data-campo="aviso-perfis">
                  <Icone nome="alerta" tamanho={16} />
                  {avisoPerfis}
                </p>
              )}
              {perfis.isError ? (
                <Botao
                  variante="fantasma"
                  data-campo="retentar-perfis"
                  className={estilos.retentarPerfis}
                  carregando={perfis.isFetching}
                  onClick={() => void perfis.refetch()}
                >
                  Tentar de novo
                </Botao>
              ) : null}
            </div>
            <Campo
              rotulo="Apelido da conta"
              dica="Ex.: Conta corrente, Cartão."
              erro={erros.apelido}
              value={apelido}
              maxLength={TAMANHO_MAXIMO_APELIDO}
              autoComplete="off"
              list={apelidos.length > 0 ? idSugestoes : undefined}
              onChange={(e) => {
                setApelido(e.target.value);
                setErros(({ apelido: _, ...resto }) => resto);
              }}
              data-campo="apelido"
              required
            />
            {apelidos.length > 0 ? (
              <datalist id={idSugestoes}>
                {apelidos.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            ) : null}
          </fieldset>
        ) : null}

        {erroGeral === undefined ? null : (
          <div role="alert">
            <Aviso tom="erro" anunciar={false}>
              {erroGeral}
            </Aviso>
          </div>
        )}
        {cancelado ? <Aviso tom="info">Envio cancelado.</Aviso> : null}
        {offline ? (
          <Aviso tom="alerta">Sem conexão: o envio fica pausado até a rede voltar.</Aviso>
        ) : null}

        <div className={estilos.acoes}>
          <Botao
            type="submit"
            largo
            carregando={enviando}
            disabled={offline && !enviando}
            icone={<Icone nome="importar" tamanho={20} />}
          >
            {enviando ? "Enviando extrato…" : "Importar extrato"}
          </Botao>
          {enviando ? (
            <Botao variante="fantasma" onClick={() => controle.current?.abort()}>
              Cancelar envio
            </Botao>
          ) : null}
        </div>
      </form>
    </Cartao>
  );
});
