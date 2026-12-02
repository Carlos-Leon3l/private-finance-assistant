/**
 * Gera os icones do PWA (RF-08) em `public/icones/`, desenhados aqui mesmo (nada baixado):
 * tres barras crescentes em terracota sobre o creme do tema bege, com uma linha de base.
 * A mesma geometria sai em SVG (favicon) e em PNG (rasterizado por codigo, sem dependencias).
 *
 *   node scripts/gerar-icones.mjs          # escreve os arquivos
 *   node scripts/gerar-icones.mjs --check  # so compara; sai com 1 se algum estiver velho
 *
 * Saida deterministica (mesmos bytes sempre): um teste confere que os arquivos versionados
 * batem com o gerador.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PASTA_ICONES = join(RAIZ, "public", "icones");

/** Paleta aprovada (src/estilo/temas.css): fundo bege, serie 1 (terracota), tinta do bege. */
export const CORES_ICONE = { fundo: "#f2e8d5", barra: "#8b3906", base: "#38291b" };

// Geometria numa grade de 512. Tudo cabe no circulo seguro do maskable (raio 0,4 * 512).
const FORMAS = [
  { x: 132, y: 248, w: 64, h: 104, r: 12, cor: CORES_ICONE.barra },
  { x: 224, y: 184, w: 64, h: 168, r: 12, cor: CORES_ICONE.barra },
  { x: 316, y: 120, w: 64, h: 232, r: 12, cor: CORES_ICONE.barra },
  { x: 116, y: 364, w: 280, h: 18, r: 9, cor: CORES_ICONE.base },
];
const GRADE = 512;
/** Fundo do icone "any": quadrado arredondado (cantos transparentes). */
const RAIO_FUNDO = 112;

function hexParaRgb(hex) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}

/** Distancia com sinal ate um retangulo arredondado (< 0 dentro). */
function distancia(px, py, f) {
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const qx = Math.abs(px - cx) - (f.w / 2 - f.r);
  const qy = Math.abs(py - cy) - (f.h / 2 - f.r);
  const fora = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return fora + Math.min(Math.max(qx, qy), 0) - f.r;
}

function camadas(sangrar) {
  const fundo = sangrar
    ? { x: -GRADE, y: -GRADE, w: GRADE * 3, h: GRADE * 3, r: 0, cor: CORES_ICONE.fundo }
    : { x: 0, y: 0, w: GRADE, h: GRADE, r: RAIO_FUNDO, cor: CORES_ICONE.fundo };
  return [fundo, ...FORMAS];
}

/** Rasteriza em RGBA com 4x4 amostras por pixel (bordas suaves). */
function rasterizar(tamanho, sangrar) {
  const formas = camadas(sangrar).map((f) => ({ ...f, rgb: hexParaRgb(f.cor) }));
  const escala = GRADE / tamanho;
  const n = 4;
  const pixels = Buffer.alloc(tamanho * tamanho * 4);
  for (let y = 0; y < tamanho; y++) {
    for (let x = 0; x < tamanho; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const px = (x + (sx + 0.5) / n) * escala;
          const py = (y + (sy + 0.5) / n) * escala;
          let cor = null;
          for (const f of formas) {
            if (distancia(px, py, f) <= 0) {
              cor = f.rgb;
            }
          }
          if (cor !== null) {
            r += cor[0];
            g += cor[1];
            b += cor[2];
            a += 1;
          }
        }
      }
      const i = (y * tamanho + x) * 4;
      // Cor media das amostras cobertas (sem pre-multiplicar) + cobertura como alfa.
      pixels[i] = a ? Math.round(r / a) : 0;
      pixels[i + 1] = a ? Math.round(g / a) : 0;
      pixels[i + 2] = a ? Math.round(b / a) : 0;
      pixels[i + 3] = Math.round((a / (n * n)) * 255);
    }
  }
  return pixels;
}

function bloco(tipo, conteudo) {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(conteudo.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "ascii"), conteudo]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo) >>> 0);
  return Buffer.concat([tamanho, corpo, crc]);
}

/** PNG RGBA 8 bits, filtro 0 em todas as linhas. */
function png(tamanho, pixels) {
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(tamanho, 0);
  cabecalho.writeUInt32BE(tamanho, 4);
  cabecalho[8] = 8; // bits por canal
  cabecalho[9] = 6; // RGBA
  const linhas = Buffer.alloc((tamanho * 4 + 1) * tamanho);
  for (let y = 0; y < tamanho; y++) {
    pixels.copy(linhas, y * (tamanho * 4 + 1) + 1, y * tamanho * 4, (y + 1) * tamanho * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", cabecalho),
    bloco("IDAT", deflateSync(linhas, { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

function svg() {
  const rect = (f) =>
    `  <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="${f.r}" fill="${f.cor}"/>`;
  const fundo = camadas(false)[0];
  return [
    // O namespace SVG e um identificador, nao uma requisicao (permitido no teste de URLs).
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRADE} ${GRADE}" role="img">`,
    "  <title>Assistente financeiro</title>",
    rect(fundo),
    ...FORMAS.map(rect),
    "</svg>",
    "",
  ].join("\n");
}

/** Nome do arquivo -> conteudo. */
export function gerarIcones() {
  return {
    "icone.svg": Buffer.from(svg(), "utf8"),
    "icone-192.png": png(192, rasterizar(192, false)),
    "icone-512.png": png(512, rasterizar(512, false)),
    "icone-maskable-512.png": png(512, rasterizar(512, true)),
    "apple-touch-icon.png": png(180, rasterizar(180, true)),
  };
}

function principal() {
  const checar = process.argv.includes("--check");
  let velhos = 0;
  for (const [nome, conteudo] of Object.entries(gerarIcones())) {
    const caminho = join(PASTA_ICONES, nome);
    if (checar) {
      let atual = null;
      try {
        atual = readFileSync(caminho);
      } catch {
        atual = null;
      }
      if (atual === null || !atual.equals(conteudo)) {
        process.stderr.write(`icone desatualizado: public/icones/${nome}\n`);
        velhos++;
      }
    } else {
      writeFileSync(caminho, conteudo);
    }
  }
  process.exit(velhos > 0 ? 1 : 0);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  principal();
}
