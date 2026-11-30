import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LIMITE_PRESENCA_MS,
  movimentoReduzido,
  transicaoDePaginaDisponivel,
  usePresenca,
} from "../../src/ui/componentes/presenca";
import { simularMovimentoReduzido } from "./movimento";

function Camada({ aberta }: { aberta: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { montado, fase } = usePresenca(aberta, ref);
  if (!montado) {
    return null;
  }
  return (
    <div ref={ref} data-testid="camada" data-fase={fase}>
      <span data-testid="filho">conteudo</span>
    </div>
  );
}

const camada = () => screen.queryByTestId("camada");

let desfazer: (() => void) | null = null;

beforeEach(() => {
  desfazer = null;
});

afterEach(() => {
  desfazer?.();
  vi.useRealTimers();
});

describe("usePresenca", () => {
  it("fechada nao monta nada", () => {
    render(<Camada aberta={false} />);
    expect(camada()).toBeNull();
  });

  it("entra em 'entrando' e vira 'aberta' no animationend do proprio elemento", () => {
    const { rerender } = render(<Camada aberta={false} />);
    rerender(<Camada aberta />);
    expect(camada()?.dataset.fase).toBe("entrando");
    // Evento borbulhado de um filho nao conta.
    fireEvent.animationEnd(screen.getByTestId("filho"));
    expect(camada()?.dataset.fase).toBe("entrando");
    fireEvent.animationEnd(camada() as HTMLElement);
    expect(camada()?.dataset.fase).toBe("aberta");
  });

  it("ao fechar fica montada em 'saindo' e desmonta no animationend do proprio elemento", () => {
    const { rerender } = render(<Camada aberta />);
    rerender(<Camada aberta={false} />);
    expect(camada()?.dataset.fase).toBe("saindo");
    fireEvent.animationEnd(screen.getByTestId("filho"));
    expect(camada()).not.toBeNull();
    fireEvent.animationEnd(camada() as HTMLElement);
    expect(camada()).toBeNull();
  });

  it("desmonta pelo timer de seguranca se o animationend nunca chegar", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Camada aberta />);
    rerender(<Camada aberta={false} />);
    act(() => {
      vi.advanceTimersByTime(LIMITE_PRESENCA_MS - 1);
    });
    expect(camada()?.dataset.fase).toBe("saindo");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(camada()).toBeNull();
  });

  it("reabrir durante a saida cancela a saida (nem evento nem timer desmontam)", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Camada aberta />);
    const elemento = camada();
    rerender(<Camada aberta={false} />);
    expect(camada()?.dataset.fase).toBe("saindo");
    rerender(<Camada aberta />);
    expect(camada()).toBe(elemento);
    expect(camada()?.dataset.fase).toBe("entrando");
    fireEvent.animationEnd(camada() as HTMLElement);
    act(() => {
      vi.advanceTimersByTime(LIMITE_PRESENCA_MS * 2);
    });
    expect(camada()?.dataset.fase).toBe("aberta");
  });

  it("com prefers-reduced-motion nao anima: abre ja 'aberta' e desmonta na hora", () => {
    desfazer = simularMovimentoReduzido(true);
    const { rerender } = render(<Camada aberta={false} />);
    rerender(<Camada aberta />);
    expect(camada()?.dataset.fase).toBe("aberta");
    rerender(<Camada aberta={false} />);
    expect(camada()).toBeNull();
  });
});

describe("deteccao de movimento", () => {
  it("sem matchMedia (ou se ele lancar) assume movimento normal", () => {
    expect(movimentoReduzido()).toBe(false);
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => {
        throw new Error("indisponivel");
      },
    });
    desfazer = () => Reflect.deleteProperty(window, "matchMedia");
    expect(movimentoReduzido()).toBe(false);
  });

  it("transicao de pagina so com suporte a View Transitions e sem movimento reduzido", () => {
    expect(transicaoDePaginaDisponivel()).toBe(false);
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: () => undefined,
    });
    try {
      expect(transicaoDePaginaDisponivel()).toBe(true);
      desfazer = simularMovimentoReduzido(true);
      expect(transicaoDePaginaDisponivel()).toBe(false);
    } finally {
      Reflect.deleteProperty(document, "startViewTransition");
    }
  });
});
