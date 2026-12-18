#!/usr/bin/env python3
"""Verifica e opcionalmente separa fotos/anexos de um backup, sem rede ou restauração."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path

FORMAT = "rwdent-backup-clinica-v2"
TABLES = {
    "pacientes", "agendamentos", "profissionais", "procedimentos_dentes",
    "atendimentos_odonto", "plano_tratamento", "financeiro_config",
    "prontuarios", "anamneses", "lista_espera",
}
EXTENDED_TABLES = {"estoque_lotes", "rwdent_orcamento_acompanhamento"}
BUCKETS = {"galeria", "branding"}

def valid_segment(value):
    return (isinstance(value, str) and value not in {"", ".", ".."}
            and not any(x in value for x in ("/", "\\", ":", "%", "?", "#", "\x00"))
            and not any(ord(x) < 32 or ord(x) == 127 for x in value))

def verify(archive):
    if not isinstance(archive, dict) or archive.get("formato") != FORMAT:
        raise ValueError("Formato não reconhecido.")
    clinic = str(archive["clinica"]["id"])
    if not valid_segment(clinic):
        raise ValueError("Clínica inválida.")
    tables, files, manifest = archive["tabelas"], archive["arquivos"], archive["manifesto"]
    if set(tables) not in (TABLES, TABLES | EXTENDED_TABLES) or not isinstance(files, list):
        raise ValueError("Escopo inválido.")
    for name, rows in tables.items():
        if not isinstance(rows, list) or any(str(row["clinica_id"]) != clinic for row in rows):
            raise ValueError("Registro fora do escopo.")
        keys = ("orcamento_id", "criado_em") if name == "rwdent_orcamento_acompanhamento" else ("id",)
        if len({tuple(str(row[k]) for k in keys) for row in rows}) != len(rows) or manifest["tabelas"][name] != len(rows):
            raise ValueError("Contagem divergente.")
    seen, decoded = set(), []
    for entry in files:
        parts = entry["path"].split("/")
        bucket = entry["bucket"]
        if bucket not in BUCKETS or len(parts) < 2 or parts[0] != clinic or not all(map(valid_segment, parts)):
            raise ValueError("Caminho inseguro.")
        key = (bucket, *parts)
        if key in seen:
            raise ValueError("Arquivo duplicado.")
        seen.add(key)
        if entry.get("encoding") != "base64":
            raise ValueError("Formato de arquivo inválido.")
        data = base64.b64decode(entry["conteudo"], validate=True)
        if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError("Conteúdo corrompido.")
        decoded.append((key, data))
    if manifest["total_arquivos"] != len(files) or manifest["bytes_originais"] != sum(len(data) for _, data in decoded):
        raise ValueError("Manifesto divergente.")
    return decoded

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("backup", type=Path)
    parser.add_argument("--extrair", type=Path, help="Cria pasta nova privada com somente os arquivos verificados.")
    args = parser.parse_args()
    try:
        data = json.loads(args.backup.read_text(encoding="utf-8"))
        decoded = verify(data)
        if args.extrair:
            os.umask(0o077)
            args.extrair.mkdir(mode=0o700, parents=False, exist_ok=False)
            for key, content in decoded:
                path = args.extrair.joinpath(*key)
                path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                with path.open("xb") as f:
                    f.write(content)
        print(f"Verificação válida: {len(decoded)} arquivo(s), {sum(map(len, data['tabelas'].values()))} registro(s).")
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        print("Backup não verificado. Nenhum conteúdo deve ser restaurado. Motivo:", type(exc).__name__)
        raise SystemExit(1)

if __name__ == "__main__":
    main()
