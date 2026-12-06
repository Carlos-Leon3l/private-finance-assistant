/**
 * Campo de busca da tela Transacoes, isolado e com timers falsos (deterministico).
 * Cobre a corrida que deixava o teste da tela instavel sob carga: a URL "ecoa" a busca
 * aplicada DEPOIS que a pessoa ja digitou de novo, e o eco nao pode apagar o que foi digitado.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ATRASO_BUSCA_MS, type FiltrosTela } from "../../../../src/nucleo/dominio/transacoes";
import { CampoBusca } from "../../../../src/ui/telas/transacoes/Filtros";

type Mudanca = (atual: FiltrosTela) => FiltrosTela;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(buscaInicial?: string) {
  const mudancas: FiltrosTela[] = [];
  let filtros: FiltrosTela = buscaInicial === undefined ? {} : { busca: buscaInicial };
  const alterar = vi.fn((mudanca: Mudanca) => {
    filtros = mudanca(filtros);
    mudancas.push(filtros);
  });
  const vista = render(<CampoBusca busca={filtros.busca} alterar={alterar} />);
  const campo = () => screen.getByRole("searchbox", { name: "Buscar na descrição" });
  /** A URL mudou e o React redesenhou o campo com a busca nova. */
  const ecoarUrl = () => vista.rerender(<CampoBusca busca={filtros.busca} alterar={alterar} />);
  /** A URL mudou por fora (voltar/avancar do navegador). */
  const urlPorFora = (busca: string | undefined) => {
    filtros = busca === undefined ? {} : { busca };
    vista.rerender(<CampoBusca busca={busca} alterar={alterar} />);
  };
  return { mudancas, campo, ecoarUrl, urlPorFora, alterar };
}

describe("CampoBusca", () => {
  it("so aplica depois da pausa, uma vez, com o texto final", () => {
    const { mudancas, campo } = montar();
    for (const parcial of ["m", "me", "mer", "merc"]) {
      fireEvent.change(campo(), { target: { value: parcial } });
    }
    expect(mudancas).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(ATRASO_BUSCA_MS);
    });
    expect(mudancas).toEqual([{ busca: "merc" }]);
  });

  it("eco atrasado da URL nao apaga o que a pessoa ja digitou depois", () => {
    const { mudancas, campo, ecoarUrl } = montar("merc");
    fireEvent.change(campo(), { target: { value: "mercado" } });
    act(() => {
      vi.advanceTimersByTime(ATRASO_BUSCA_MS);
    });
    expect(mudancas.at(-1)).toEqual({ busca: "mercado" });

    // A pessoa apaga o campo ANTES de o React redesenhar com `?busca=mercado`.
    fireEvent.change(campo(), { target: { value: "" } });
    ecoarUrl();
    expect((campo() as HTMLInputElement).value).toBe("");
    act(() => {
      vi.advanceTimersByTime(ATRASO_BUSCA_MS);
    });
    expect(mudancas.at(-1)).toEqual({});
  });

  it("mudanca da URL por fora (voltar, limpar filtros) ainda atualiza o campo", () => {
    const alterar = vi.fn();
    const vista = render(<CampoBusca busca="mercado" alterar={alterar} />);
    const campo = () => screen.getByRole("searchbox", { name: "Buscar na descrição" });
    vista.rerender(<CampoBusca busca={undefined} alterar={alterar} />);
    expect((campo() as HTMLInputElement).value).toBe("");
    vista.rerender(<CampoBusca busca="padaria" alterar={alterar} />);
    expect((campo() as HTMLInputElement).value).toBe("padaria");
    expect(alterar).not.toHaveBeenCalled();
  });

  it("voltar para uma busca ja aplicada antes tambem atualiza o campo", () => {
    const { campo, ecoarUrl, urlPorFora, alterar } = montar();
    fireEvent.change(campo(), { target: { value: "mercado" } });
    act(() => {
      vi.advanceTimersByTime(ATRASO_BUSCA_MS);
    });
    ecoarUrl(); // eco da propria busca: consumido
    fireEvent.change(campo(), { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(ATRASO_BUSCA_MS);
    });
    ecoarUrl(); // URL sem busca
    expect((campo() as HTMLInputElement).value).toBe("");
    // "Voltar" no navegador traz `?busca=mercado` de novo.
    urlPorFora("mercado");
    expect((campo() as HTMLInputElement).value).toBe("mercado");
    expect(alterar).toHaveBeenCalledTimes(2);
  });
});
