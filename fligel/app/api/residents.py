"""Внутренний журнал. Доступ только владельцу, без публичных ссылок."""
import base64
import io
import json
import os
import re
import subprocess
import threading
from datetime import date

import xlsxwriter
from cryptography.fernet import Fernet, InvalidToken
from PIL import Image, ImageOps
from starlette.responses import Response
from starlette.routing import Route

from .. import audit
from ..db import all_, one, run, tx
from ..errors import ApiError
from ..util import Json, parse_date, parse_uuid
from .base import Ctx, api

PRIVATE = {"Cache-Control": "private, no-store"}
FIELDS = {"name": "ФИО", "country": "Гражданство", "birth": "Дата рождения",
          "kind": "Вид документа", "number": "Серия и номер", "arrival": "Заезд по факту",
          "departure": "Выезд по факту"}
SCAN = threading.BoundedSemaphore(1)


def key():
    try:
        return Fernet(os.environ["RESIDENT_KEY"])
    except (KeyError, ValueError):
        raise ApiError(503, "Владелец сервера должен настроить RESIDENT_KEY по инструкции RESIDENTS.md")


def spreadsheet(rows):
    buf = io.BytesIO()
    with xlsxwriter.Workbook(buf, {"in_memory": True}) as book:
        sheet = book.add_worksheet("Проживающие")
        head = book.add_format({"bold": True, "font_color": "white", "bg_color": "#155B61"})
        titles = ["Объект", "Номер", *FIELDS.values(), "Выезд по плану"]
        sheet.merge_range(0, 0, 0, len(titles)-1, "Внутренний журнал проживания • не является уведомлением МВД", head)
        sheet.write_row(1, 0, titles, head)
        sheet.set_column(0, len(titles)-1, 22)
        sheet.set_column(2, 2, 42)
        sheet.freeze_panes(2, 2)
        i = 1
        for b in rows:
            for p in b["people"]:
                i += 1
                values = [b["hotel"], b["room"], *(p[k] for k in FIELDS), b["check_out"]]
                for j, value in enumerate(values):
                    sheet.write_string(i, j, str(value))
        sheet.autofilter(1, 0, i, len(titles)-1)
    return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={**PRIVATE, "Content-Disposition": "attachment; filename=residents.xlsx"})


@api("owner")
def journal(c: Ctx):
    cipher = key()
    start, end = parse_date(c.q.get("from")), parse_date(c.q.get("to"))
    if not 0 <= (end-start).days <= 365:
        raise ApiError(422, "Выберите период от 1 до 366 дней")
    export = c.q.get("xlsx") == "1"
    booking_id = parse_uuid(c.q["booking_id"]) if "booking_id" in c.q else None
    with tx() as conn:
        rows = all_(conn, """SELECT b.id, b.room_id, b.check_in, b.check_out, b.guest_name, b.guests_count,
            b.status, r.name AS room, p.name AS hotel FROM bookings b
            JOIN rooms r ON r.id=b.room_id JOIN properties p ON p.id=b.property_id
            WHERE b.account_id=%s AND b.property_id=%s AND b.check_in<=%s AND b.check_out>=%s
            AND (%s::uuid IS NULL OR b.id=%s)
            AND (b.status='confirmed' OR EXISTS (SELECT FROM residents WHERE booking_id=b.id))
            ORDER BY b.check_in,r.name""", (c.account_id, parse_uuid(c.q.get("property_id")), end, start, booking_id, booking_id))
        index = {b["id"]: b for b in rows}
        for b in rows:
            b["people"] = []
        if rows:
            for row in all_(conn, "SELECT * FROM residents WHERE booking_id=ANY(%s::uuid[]) ORDER BY id", (list(index),)):
                try:
                    p = json.loads(cipher.decrypt(bytes(row["payload"])))
                except InvalidToken:
                    raise ApiError(503, "Не удалось открыть журнал. Проверьте ключ шифрования")
                if p.pop("binding") != str(row["booking_id"]):
                    raise ApiError(409, "Проверьте привязку записи")
                index[row["booking_id"]]["people"].append(dict(p, id=row["id"], version=row["version"]))
        audit.record(conn, c.account_id, c.p.user_id, "residents", "Выгрузка журнала" if export else "Просмотр журнала")
    return spreadsheet(rows) if export else Json(rows, headers=PRIVATE)


@api("owner")
def change(c: Ctx):
    bid = parse_uuid(c.path["bid"])
    data = c.data
    rid = parse_uuid(data["id"]) if data.get("id") else None
    with tx() as conn:
        b = one(conn, "SELECT * FROM bookings WHERE id=%s AND account_id=%s FOR UPDATE", (bid, c.account_id))
        if not b:
            raise ApiError(404, "Бронь не найдена")
        if rid:
            old = one(conn, "SELECT version FROM residents WHERE id=%s AND booking_id=%s", (rid, bid))
            if not old or old["version"] != data.get("version"):
                raise ApiError(409, "Запись изменилась. Обновите журнал")
        if data.get("remove") is True and rid:
            run(conn, "DELETE FROM residents WHERE id=%s AND booking_id=%s", (rid, bid))
            action = "Удаление записи"
        else:
            if not rid and b["status"] != "confirmed":
                raise ApiError(409, "Нужна подтверждённая бронь")
            p = {k: str(data.get(k) or "").strip() for k in FIELDS}
            if any(len(v)>160 for v in p.values()) or not p["name"] or not p["country"]:
                raise ApiError(422, "Проверьте ФИО, гражданство и длину полей (до 160 символов)")
            if p["number"] and not p["kind"]:
                raise ApiError(422, "Укажите вид документа")
            if p["kind"] == "Паспорт РФ" and p["number"] and not re.fullmatch(r"[0-9]{10}", p["number"].replace(" ", "")):
                raise ApiError(422, "Серия и номер паспорта РФ должны содержать 10 цифр")
            for k in ("arrival", "birth", "departure"):
                if k == "arrival" or p[k]:
                    p[k] = parse_date(p[k], FIELDS[k]).isoformat()
            now = date.today().isoformat()
            if not (p["birth"] <= p["arrival"] <= (p["departure"] or now) <= now):
                raise ApiError(422, "Проверьте даты рождения, фактического заезда и выезда")
            if not b["check_in"] <= date.fromisoformat(p["arrival"]) < b["check_out"] or (
                    p["departure"] and date.fromisoformat(p["departure"]) > b["check_out"]):
                raise ApiError(422, "Даты выходят за пределы брони. Сначала измените бронь")
            payload = key().encrypt(json.dumps(dict(p, binding=str(b["id"]))).encode())
            if rid:
                run(conn, "UPDATE residents SET payload=%s, version=version+1 WHERE id=%s AND booking_id=%s", (payload, rid, bid))
            else:
                count = one(conn, "SELECT count(*) AS n FROM residents WHERE booking_id=%s", (bid,))
                if count["n"] >= b["guests_count"]:
                    raise ApiError(409, "Сначала увеличьте число гостей в брони")
                run(conn, "INSERT INTO residents(booking_id,payload) VALUES (%s,%s)", (bid, payload))
            action = "Запись проживания"
        audit.record(conn, c.account_id, c.p.user_id, "residents", action, "booking", bid)


def candidates(text):
    names = []
    dates = []
    for line in text.upper().splitlines():
        line = line.strip()
        if re.fullmatch("[А-ЯЁ-]{2,45}", line) and line not in {"РОССИЯ","РОССИЙСКАЯ","ФЕДЕРАЦИЯ","МУЖ","ЖЕН","ФАМИЛИЯ","ИМЯ","ОТЧЕСТВО"}:
            names.append(line.title())
        for d, m, y in re.findall(r"(\d{2})[. /-](\d{2})[. /-](\d{4})", line):
            try:
                dates.append(date(int(y), int(m), int(d)).isoformat())
            except ValueError:
                pass
    return {"name": " ".join(names[:3]) if len(names)>=2 else "", "birth": min(dates, default="")}


@api("owner")
def scan(c: Ctx):
    key()
    if not SCAN.acquire(False):
        raise ApiError(429, "Распознавание занято. Повторите через минуту")
    try:
        raw = c.data.get("image")
        if not isinstance(raw, str) or len(raw)>2000000:
            raise ValueError()
        with Image.open(io.BytesIO(base64.b64decode(raw, validate=True)), formats=["JPEG"]) as img:
            if img.width*img.height > 5000000:
                raise ValueError()
            buf = io.BytesIO()
            ImageOps.autocontrast(img.convert("L")).save(buf, "PNG")
        result = subprocess.run(["tesseract","stdin","stdout","-l","rus","--psm","6"],
                                input=buf.getvalue(), capture_output=True, timeout=15, check=True)
        return Json(candidates(result.stdout.decode()), headers=PRIVATE)
    except (ValueError, OSError, Image.DecompressionBombError, subprocess.SubprocessError):
        raise ApiError(422, "Не удалось прочитать фото. Проверьте кадр или заполните поля вручную")
    finally:
        SCAN.release()


routes = [Route("/api/residents", journal), Route("/api/residents/scan", scan, methods=["POST"]),
          Route("/api/residents/{bid}", change, methods=["POST"])]
