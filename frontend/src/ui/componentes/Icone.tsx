/**
 * Icones de traco (24x24, 1.75px), desenhados aqui: sem biblioteca, herdam `currentColor`.
 * Sempre decorativos (aria-hidden): o significado vem do texto ao lado.
 */

const CAMINHOS = {
  painel: "M4 13h6V4H4zM14 20h6v-9h-6zM14 8h6V4h-6zM4 20h6v-3H4z",
  transacoes: "M4 7h16M4 12h16M4 17h10",
  importar: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14",
  categorias: "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 17h7",
  mercado: "M4 19h16M5 15.5l4.5-5 3.5 3 6-7M15 6.5h4v4",
  externo: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  editar: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  alerta: "M12 4 3 19.5h18zM12 10v4.5M12 17.2v.3",
  sobe: "M12 19V6M6.5 11.5 12 6l5.5 5.5",
  desce: "M12 5v13M6.5 12.5 12 18l5.5-5.5",
  neutro: "M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  fechar: "M6 6l12 12M18 6 6 18",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.8v.3",
  offline:
    "M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.6-2.3M2 8.8A14.5 14.5 0 0 1 7 6M22 8.8A14.5 14.5 0 0 0 11 4.6M12 20h.01",
  repetir: "M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4",
  tema: "M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z",
  vazio: "M4 8h16v11H4zM4 8l2-4h12l2 4M9 12h6",
  recolherMenu: "M4 5h16v14H4zM9 5v14M16 9.5 13.5 12l2.5 2.5",
  expandirMenu: "M4 5h16v14H4zM9 5v14M13.5 9.5 16 12l-2.5 2.5",
  ia: "M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M6 6h12v12H6zM10 10h4v4h-4z",
  pessoa: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
  sair: "M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l4-4-4-4M14 12H4",
  pessoas:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 13.5a6.5 6.5 0 0 1 3.5 6.5",
  copiar: "M9 9h11v11H9zM5 15H4V4h11v1",
  casa: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  chave:
    "M14.5 9.5a4.5 4.5 0 1 0-3.2 4.3L13 15.5h2v2h2v2h3v-3l-5.8-5.8a4.5 4.5 0 0 0 .3-1.2zM8 8.5v.3",
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

export interface PropsIcone {
  readonly nome: NomeIcone;
  readonly tamanho?: number;
  readonly className?: string | undefined;
}

export function Icone({ nome, tamanho = 20, className }: PropsIcone) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}
