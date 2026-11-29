import axe from "axe-core";

/** Roda o axe no documento (jsdom) e devolve as violacoes em texto legivel. */
export async function violacoesAxe(alvo: Element | Document = document): Promise<string[]> {
  const resultado = await axe.run(alvo, {
    // jsdom nao calcula layout/cores: contraste e verificado na prancha da #12.
    rules: { "color-contrast": { enabled: false } },
  });
  return resultado.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
  );
}
