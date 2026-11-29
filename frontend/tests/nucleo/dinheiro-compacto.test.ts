import { describe, expect, it } from "vitest";
import { formatarCentavosCompacto } from "../../src/nucleo";

describe("formatarCentavosCompacto (eixos de grafico)", () => {
  it.each([
    [0, "R$ 0"],
    [-1, "R$ 0"],
    [49, "R$ 0"],
    [50, "R$ 1"],
    [85_000, "R$ 850"],
    [-85_000, "-R$ 850"],
    [99_949, "R$ 999"],
    [99_950, "R$ 1 mil"],
    [100_000, "R$ 1 mil"],
    [123_456, "R$ 1,2 mil"],
    [125_000, "R$ 1,3 mil"],
    [1_000_000, "R$ 10 mil"],
    [-1_250_000, "-R$ 12,5 mil"],
    [99_996_000, "R$ 1 mi"],
    [250_000_000, "R$ 2,5 mi"],
    [Number.MAX_SAFE_INTEGER, "R$ 90.072 bi"],
    [BigInt("123456789012345"), "R$ 1.234,6 bi"],
  ])("%s -> %s", (centavos, esperado) => {
    expect(formatarCentavosCompacto(centavos)).toBe(esperado);
  });

  it("aceita bigint acima de 2^31 e rejeita fracao", () => {
    expect(formatarCentavosCompacto(BigInt(2_147_483_648))).toBe("R$ 21,5 mi");
    expect(() => formatarCentavosCompacto(1.5)).toThrow(RangeError);
  });
});
