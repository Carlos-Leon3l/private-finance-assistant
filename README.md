# Assistente Financeiro Local

Assistente pessoal de finanças que roda inteiramente no próprio computador,
com uma IA local — sem enviar dados para a nuvem.

## Para que serve

- Organizar e acompanhar gastos do dia a dia
- Visualizar métricas e a evolução financeira
- Receber resumos e lembretes úteis gerados pela IA

## Estrutura

```
backend/    API e processamento (Python)
frontend/   interface web (PWA)
```

O frontend conversa com o backend apenas pela API HTTP (`/api/v1`, contrato OpenAPI),
então cada parte pode evoluir — ou ser trocada — de forma independente.

## Status

Em desenvolvimento.
