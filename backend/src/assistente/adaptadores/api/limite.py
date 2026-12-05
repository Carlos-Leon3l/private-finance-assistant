"""Limite de tentativas em memoria (RF-06), com janela deslizante e relogio injetavel.

- **Por login** (normalizado): `max_login` falhas na janela bloqueiam aquele login; durante
  o bloqueio ate a senha certa recebe 429 (quem chama nem executa o Argon2).
- **Global de login:** `max_global` falhas na janela (de quaisquer logins) bloqueiam todo
  login. Atras do `tailscale serve` todo IP chega como `127.0.0.1`: por isso nao ha limite
  por IP.
- **Codigos** (convite e redefinicao): `max_codigos` falhas na janela, global.

Um sucesso zera o contador daquele login (o global so esvazia com o tempo). A espera
devolvida (`Retry-After`) e em segundos inteiros, arredondada para cima e >= 1.

O estado vive no processo: reiniciar a API zera os contadores (aceitavel para uma casa).
Nada aqui registra o login em log. O numero de logins acompanhados e limitado
(`max_chaves`): acima disso os mais antigos saem, para o mapa nao crescer sem fim.
"""

import math
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable

__all__ = [
    "JANELA_S",
    "MAX_CODIGOS",
    "MAX_GLOBAL",
    "MAX_LOGIN",
    "LimitadorTentativas",
]

JANELA_S = 15 * 60
MAX_LOGIN = 5
MAX_GLOBAL = 30
MAX_CODIGOS = 10
MAX_CHAVES = 10_000

RelogioSegundos = Callable[[], float]


class LimitadorTentativas:
    def __init__(
        self,
        relogio: RelogioSegundos = time.monotonic,
        *,
        janela_s: float = JANELA_S,
        max_login: int = MAX_LOGIN,
        max_global: int = MAX_GLOBAL,
        max_codigos: int = MAX_CODIGOS,
        max_chaves: int = MAX_CHAVES,
    ) -> None:
        self._relogio = relogio
        self._janela = janela_s
        self._max_login = max_login
        self._max_global = max_global
        self._max_codigos = max_codigos
        self._max_chaves = max_chaves
        self._trava = threading.Lock()
        self._por_login: OrderedDict[str, deque[float]] = OrderedDict()
        self._global: deque[float] = deque()
        self._codigos: deque[float] = deque()

    # ----------------------------------------------------------------- consultas

    def espera_login(self, login: str) -> int | None:
        """Segundos ate poder tentar de novo, ou None se o login pode ser avaliado."""
        with self._trava:
            agora = self._relogio()
            esperas = [self._espera(self._global, self._max_global, agora)]
            falhas = self._por_login.get(login)
            if falhas is not None:
                esperas.append(self._espera(falhas, self._max_login, agora))
                if not falhas:
                    del self._por_login[login]
            validas = [e for e in esperas if e is not None]
            return max(validas) if validas else None

    def espera_codigos(self) -> int | None:
        with self._trava:
            return self._espera(self._codigos, self._max_codigos, self._relogio())

    # ---------------------------------------------------------------- registros

    def falha_login(self, login: str) -> None:
        with self._trava:
            agora = self._relogio()
            falhas = self._por_login.pop(login, None)
            if falhas is None:
                falhas = deque()
            falhas.append(agora)
            self._por_login[login] = falhas  # mais recente no fim
            while len(self._por_login) > self._max_chaves:
                self._por_login.popitem(last=False)
            self._global.append(agora)

    def sucesso_login(self, login: str) -> None:
        with self._trava:
            self._por_login.pop(login, None)

    def falha_codigo(self) -> None:
        with self._trava:
            self._codigos.append(self._relogio())

    # ------------------------------------------------------------------ interno

    def _espera(self, falhas: deque[float], maximo: int, agora: float) -> int | None:
        limite = agora - self._janela
        while falhas and falhas[0] <= limite:
            falhas.popleft()
        if len(falhas) < maximo:
            return None
        # Volta a avaliar quando sair da janela a falha que mantem a contagem no maximo.
        libera_em = falhas[len(falhas) - maximo] + self._janela
        return max(1, math.ceil(libera_em - agora))
