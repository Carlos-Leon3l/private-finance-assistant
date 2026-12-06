import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// `findBy*`/`waitFor` esperam ate 1 s por padrao. Com a suite inteira em paralelo (e o
// primeiro carregamento das telas lazy, ainda sem cache de transformacao), 1 s nao bastou
// algumas vezes. 5 s so pesa quando o teste ja ia falhar.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
