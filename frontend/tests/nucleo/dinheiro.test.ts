import { describe, expect, it } from "vitest";
import { formatarCentavos, paraCentavosInteiros } from "../../src/nucleo";

describe("formatarCentavos", () => {
  it.each([
    [0, "R$ 0,00"],
    [-0, "R$ 0,00"],
    [1, "R$ 0,01"],
    [-1, "-R$ 0,01"],
    [99, "R$ 0,99"],
    [100, "R$ 1,00"],
    [-100, "-R$ 1,00"],
    [123456, "R$ 1.234,56"],
    [-123456, "-R$ 1.234,56"],
    [100000, "R$ 1.000,00"],
    [99999999, "R$ 999.999,99"],
    [100000000, "R$ 1.000.000,00"],
  ])("%s -> %s", (centavos, esperado) => {
    expect(formatarCentavos(centavos)).toBe(esperado);
  });

  it("formata valores acima de 2^31 centavos (R$ 21 milhoes+) sem perda", () => {
    expect(formatarCentavos(2 ** 31)).toBe("R$ 21.474.836,48");
    expect(formatarCentavos(-(2 ** 31) - 1)).toBe("-R$ 21.474.836,49");
    expect(formatarCentavos(2 ** 32 + 7)).toBe("R$ 42.949.673,03");
  });

  it("formata Number.MAX_SAFE_INTEGER exatamente", () => {
    expect(formatarCentavos(Number.MAX_SAFE_INTEGER)).toBe("R$ 90.071.992.547.409,91");
    expect(formatarCentavos(-Number.MAX_SAFE_INTEGER)).toBe("-R$ 90.071.992.547.409,91");
  });

  it("aceita bigint (inclusive alem do intervalo seguro de number)", () => {
    expect(formatarCentavos(BigInt(-123456))).toBe("-R$ 1.234,56");
    expect(formatarCentavos(BigInt("123456789012345678901"))).toBe(
      "R$ 1.234.567.890.123.456.789,01",
    );
  });

  it.each([1.5, 0.1, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    "rejeita %s (nao inteiro exato)",
    (valor) => {
      expect(() => formatarCentavos(valor)).toThrow(RangeError);
    },
  );

  it("paraCentavosInteiros devolve bigint exato", () => {
    expect(paraCentavosInteiros(2 ** 40)).toBe(BigInt(2 ** 40));
  });
});
