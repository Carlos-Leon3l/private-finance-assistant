import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  compararDatasCivis,
  dataCivilParaIso,
  diasNoMes,
  formatarDataCivil,
  lerDataCivil,
  NOMES_MESES,
  nomeMes,
  tentarLerDataCivil,
  validarDataCivil,
} from "../../src/nucleo";

describe("datas civis independem do fuso (RNF-05)", () => {
  let tzOriginal: string | undefined;

  beforeEach(() => {
    tzOriginal = process.env.TZ;
  });

  afterEach(() => {
    if (tzOriginal === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = tzOriginal;
    }
  });

  it.each(["UTC", "America/Sao_Paulo", "Asia/Tokyo", "Pacific/Kiritimati", "Etc/GMT+12"])(
    "TZ=%s: 2026-11-01 -> 01/11/2026",
    (fuso) => {
      process.env.TZ = fuso;
      expect(formatarDataCivil("2026-11-01")).toBe("01/11/2026");
      expect(lerDataCivil("2026-11-01")).toEqual({ ano: 2026, mes: 11, dia: 1 });
      expect(formatarDataCivil("2026-01-01")).toBe("01/01/2026");
      expect(formatarDataCivil("2024-12-31")).toBe("31/12/2024");
    },
  );

  it("a troca de TZ em runtime e efetiva (prova de que o teste acima nao e vazio)", () => {
    process.env.TZ = "America/Sao_Paulo";
    // O jeito errado: new Date("AAAA-MM-DD") e meia-noite UTC -> dia anterior no Brasil.
    expect(new Date("2026-11-01").getDate()).toBe(31);
    process.env.TZ = "Asia/Tokyo";
    expect(new Date("2026-11-01").getDate()).toBe(1);
  });
});

describe("lerDataCivil", () => {
  it("rejeita formatos e dias inexistentes", () => {
    for (const texto of [
      "2026-2-01",
      "01/11/2026",
      "2026-11-01T00:00:00Z",
      "2026-13-01",
      "2026-00-10",
      "2026-02-29",
      "2026-04-31",
      "2026-11-00",
      "",
    ]) {
      expect(() => lerDataCivil(texto)).toThrow(RangeError);
      expect(tentarLerDataCivil(texto)).toBeNull();
    }
  });

  it("aceita 29/02 em ano bissexto", () => {
    expect(lerDataCivil("2024-02-29")).toEqual({ ano: 2024, mes: 2, dia: 29 });
    expect(diasNoMes(2000, 2)).toBe(29);
    expect(diasNoMes(1900, 2)).toBe(28);
  });

  it("mensagem de erro nao repete o texto recebido", () => {
    expect(() => lerDataCivil("segredo-123")).toThrow(/^(?!.*segredo)/);
  });
});

describe("formatacao e nomes de mes", () => {
  it("formata objeto e converte de volta para ISO", () => {
    expect(formatarDataCivil({ ano: 2026, mes: 3, dia: 9 })).toBe("09/03/2026");
    expect(dataCivilParaIso({ ano: 2026, mes: 3, dia: 9 })).toBe("2026-03-09");
  });

  it("nomes de mes em pt-BR", () => {
    expect(NOMES_MESES).toHaveLength(12);
    expect(nomeMes(1)).toBe("janeiro");
    expect(nomeMes(3)).toBe("março");
    expect(nomeMes(11)).toBe("novembro");
    expect(() => nomeMes(0)).toThrow(RangeError);
    expect(() => nomeMes(13)).toThrow(RangeError);
    expect(() => nomeMes(1.5)).toThrow(RangeError);
  });

  it("compara datas civis", () => {
    const a = lerDataCivil("2026-10-31");
    const b = lerDataCivil("2026-11-01");
    expect(compararDatasCivis(a, b)).toBeLessThan(0);
    expect(compararDatasCivis(b, a)).toBeGreaterThan(0);
    expect(compararDatasCivis(a, a)).toBe(0);
  });
});

describe("formatarDataCivil com objeto valida o calendario", () => {
  it.each([
    { ano: 2026, mes: 0, dia: 1 },
    { ano: 2026, mes: 13, dia: 1 },
    { ano: 2026, mes: 2, dia: 29 },
    { ano: 2026, mes: 4, dia: 31 },
    { ano: 2026, mes: 11, dia: 0 },
    { ano: 2026, mes: 11, dia: 32 },
    { ano: 2026, mes: 1.5, dia: 1 },
    { ano: 2026, mes: 1, dia: 1.5 },
    { ano: 0, mes: 1, dia: 1 },
    { ano: 10000, mes: 1, dia: 1 },
    { ano: Number.NaN, mes: 1, dia: 1 },
  ])("rejeita %j", (data) => {
    expect(() => formatarDataCivil(data)).toThrow(RangeError);
    expect(() => dataCivilParaIso(data)).toThrow(RangeError);
    expect(() => validarDataCivil(data)).toThrow(RangeError);
  });

  it("aceita 29/02 so em ano bissexto", () => {
    expect(formatarDataCivil({ ano: 2024, mes: 2, dia: 29 })).toBe("29/02/2024");
    expect(formatarDataCivil({ ano: 2000, mes: 2, dia: 29 })).toBe("29/02/2000");
    expect(() => formatarDataCivil({ ano: 1900, mes: 2, dia: 29 })).toThrow(RangeError);
    expect(formatarDataCivil({ ano: 2026, mes: 12, dia: 31 })).toBe("31/12/2026");
  });
});
