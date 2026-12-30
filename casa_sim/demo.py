"""Genera `docs/datos.js`, el archivo que alimenta la web."""

import json
import os

from . import model


def construir(ruta_docs="docs"):
    datos = model.datos_demo()
    os.makedirs(ruta_docs, exist_ok=True)
    destino = os.path.join(ruta_docs, "datos.js")
    with open(destino, "w", encoding="utf-8") as f:
        f.write("// Generado por `python3 -m casa_sim demo`. No editar a mano.\n")
        f.write("window.DATOS = ")
        json.dump(datos, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    return destino
