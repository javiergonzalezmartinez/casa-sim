"""Cliente de la API v2 de SolarEdge con OAuth 2.0 (Authorization Code).

La v1 se apagó el 3 de noviembre de 2026. La v2 usa Bearer token y un
`refresh_token` que rota en cada renovación: el nuevo hay que guardarlo o la
integración se pierde.

Credenciales: fuera del repositorio. El secreto del cliente se copia con
`tools vault write-file` y el refresh token vive en un JSON privado.
"""

import json
import os
import time
import urllib.parse
import urllib.request

TOKEN_URL = "https://monitoringapi.solaredge.com/v2/oauth2/token"
BASE = "https://monitoringapi.solaredge.com/v2"

# Límite del plan gratuito: 10 llamadas por minuto. Se deja margen.
SEGUNDOS_ENTRE_LLAMADAS = 6.5


class Credenciales:
    def __init__(self, cliente_id, ruta_secreto, ruta_tokens):
        self.cliente_id = cliente_id
        self.ruta_secreto = ruta_secreto
        self.ruta_tokens = ruta_tokens
        self.access_token = None
        self.expira = 0.0
        self._ultima_llamada = 0.0

    def _secreto(self):
        with open(self.ruta_secreto, encoding="utf-8") as f:
            return f.read().strip()

    def _tokens(self):
        if not os.path.exists(self.ruta_tokens):
            raise RuntimeError("falta el archivo de tokens: %s" % self.ruta_tokens)
        with open(self.ruta_tokens, encoding="utf-8") as f:
            return json.load(f)

    def _guardar_tokens(self, datos):
        # El refresh token rota: si se pierde el último, hay que volver a
        # autorizar. Se escribe aparte y se cambia de golpe, ya con 0600.
        temporal = self.ruta_tokens + ".tmp"
        with open(os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w",
                  encoding="utf-8") as f:
            json.dump(datos, f, indent=2)
        os.replace(temporal, self.ruta_tokens)

    def renovar(self):
        tokens = self._tokens()
        cuerpo = json.dumps({
            "grant_type": "refresh_token",
            "refresh_token": tokens["refresh_token"],
            "client_id": self.cliente_id,
            "client_secret": self._secreto(),
        }).encode("utf-8")
        peticion = urllib.request.Request(
            TOKEN_URL, data=cuerpo,
            headers={"Content-Type": "application/json", "Accept": "application/json"})
        with urllib.request.urlopen(peticion, timeout=30) as respuesta:
            datos = json.loads(respuesta.read().decode("utf-8"))
        self.access_token = datos["access_token"]
        self.expira = time.time() + float(datos.get("expires_in", 7200)) - 60
        if datos.get("refresh_token"):
            tokens["refresh_token"] = datos["refresh_token"]
        tokens["access_token"] = self.access_token
        tokens["expira"] = self.expira
        self._guardar_tokens(tokens)
        return self.access_token

    def token(self):
        if not self.access_token or time.time() >= self.expira:
            self.renovar()
        return self.access_token

    def get(self, ruta, parametros=None):
        espera = SEGUNDOS_ENTRE_LLAMADAS - (time.time() - self._ultima_llamada)
        if espera > 0:
            time.sleep(espera)
        url = BASE + ruta
        if parametros:
            url += "?" + urllib.parse.urlencode(parametros)
        peticion = urllib.request.Request(
            url, headers={"Authorization": "Bearer " + self.token(),
                          "Accept": "application/json"})
        self._ultima_llamada = time.time()
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            return json.loads(respuesta.read().decode("utf-8"))
