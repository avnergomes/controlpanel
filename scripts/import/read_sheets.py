"""Planilhas exportadas do Google (.xlsx, uma por site) -> JSON com as abas de visitas.

Uso: py -3.12 scripts/import/read_sheets.py PASTA_XLSX SAIDA.json
O nome do arquivo é a chave do site (ex.: d3d.xlsx). Só as abas de visitas são lidas:
cadastros, pedidos, e-mails e formulários têm dado pessoal e ficam de fora.
"""
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import openpyxl

# Antigas primeiro: na deduplicação vence a primeira linha, como no Apps Script.
TABS = ["Visitas", "Visitantes", "Visits", "Tracking Data", "Tracking LGPD"]
# O Apps Script nunca leu a aba "Visitas" da D3D.
SKIP = {("d3d", "Visitas")}
# Mesma minimização do proxy: colunas que ajudam a identificar visitante não saem da planilha.
DROP = re.compile(
    r"(user\s*agent|session\s*id|^ip$|ip\s*address|e-?mail|screen\s*(width|height|resolution)|fingerprint|cookie)", re.I
)
SHEET_TZ = ZoneInfo("America/Sao_Paulo")


def cell(value):
    if isinstance(value, datetime):
        return value.replace(tzinfo=SHEET_TZ).isoformat()
    return value if isinstance(value, (str, int, float, bool)) or value is None else str(value)


def read_tab(ws):
    rows = ws.iter_rows(values_only=True)
    headers = [str(h).strip() if h is not None else "" for h in next(rows, [])]
    keep = [(i, h) for i, h in enumerate(headers) if h and not DROP.search(h)]
    out = []
    for row in rows:
        record = {h: cell(row[i]) if i < len(row) else None for i, h in keep}
        if any(v not in (None, "") for v in record.values()):
            out.append(record)
    return out


def main(folder, target):
    result = {}
    for path in sorted(Path(folder).glob("*.xlsx")):
        book = openpyxl.load_workbook(path, read_only=True, data_only=True)
        result[path.stem] = [
            {"tab": tab, "rows": read_tab(book[tab])}
            for tab in TABS
            if tab in book.sheetnames and (path.stem, tab) not in SKIP
        ]
    Path(target).write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    print(f"{len(result)} planilhas, {sum(len(t['rows']) for s in result.values() for t in s)} linhas")


if __name__ == "__main__":
    main(*sys.argv[1:3])
