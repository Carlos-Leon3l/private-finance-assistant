import { describe, expect, it } from "vitest";
import { diasDoPeriodo, lerDataCivil, MAX_DIAS_PERIODO, validarPeriodo } from "../../src/nucleo";

const d = lerDataCivil;

describe("diasDoPeriodo", () => {
  it("conta os dois extremos", () => {
    expect(diasDoPeriodo(d("2026-11-01"), d("2026-11-01"))).toBe(1);
    expect(diasDoPeriodo(d("2026-11-01"), d("2026-11-30"))).toBe(30);
  });
  it("atravessa fevereiro bissexto e virada de ano", () => {
    expect(diasDoPeriodo(d("2024-02-28"), d("2024-03-01"))).toBe(3);
    expect(diasDoPeriodo(d("2025-02-28"), d("2025-03-01"))).toBe(2);
    expect(diasDoPeriodo(d("2025-12-31"), d("2026-01-01"))).toBe(2);
    expect(diasDoPeriodo(d("2025-01-01"), d("2026-12-31"))).toBe(730);
  });
});

describe("validarPeriodo", () => {
  const limites = { min: "2024-12-01", max: "2026-11-30" };
  it("aceita periodo valido, inclusive 1 dia e o limite", () => {
    expect(validarPeriodo("2026-11-01", "2026-11-30", limites)).toBeNull();
    expect(validarPeriodo("2026-11-05", "2026-11-05", limites)).toBeNull();
    expect(MAX_DIAS_PERIODO).toBe(731);
    expect(validarPeriodo("2024-12-01", "2026-12-01")).toBeNull();
  });
  it("datas vazias ou inexistentes", () => {
    expect(validarPeriodo("", "2026-11-30")).toBe("Preencha as duas datas.");
    expect(validarPeriodo("2026-02-30", "2026-03-30")).toBe("Preencha as duas datas.");
  });
  it("fim antes do inicio", () => {
    expect(validarPeriodo("2026-11-10", "2026-11-09", limites)).toBe(
      "A data final é anterior à inicial.",
    );
  });
  it("mais de 24 meses (731 dias)", () => {
    expect(validarPeriodo("2024-12-01", "2026-12-02")).toBe("Escolha no máximo 24 meses.");
    expect(validarPeriodo("2024-11-30", "2026-12-01")).toBe("Escolha no máximo 24 meses.");
  });
  it("fora de min/max", () => {
    expect(validarPeriodo("2024-11-01", "2025-01-01", limites)).toBe(
      "Há extratos de 01/12/2024 a 30/11/2026.",
    );
    expect(validarPeriodo("2026-11-01", "2026-12-01", limites)).toBe(
      "Há extratos de 01/12/2024 a 30/11/2026.",
    );
  });
});
