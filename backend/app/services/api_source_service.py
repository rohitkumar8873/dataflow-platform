"""API source connector: fetch JSON from an HTTPS API and land it as a CSV file, like an upload.

The API key lives in a Databricks secret scope. It is never stored in our tables, returned to the
browser or logged.
"""
import base64
import csv
import io
import ipaddress
import json
import re
import socket
from urllib.parse import urlsplit

import requests
from databricks.sdk.errors import NotFound, ResourceAlreadyExists

from app.core.config import get_settings
from app.services import databricks_service, upload_service

SCOPE = "dataflow"
SOURCE_RE = re.compile(r"^[a-z][a-z0-9_]{0,59}$")
HEADER_RE = re.compile(r"^[A-Za-z0-9-]{1,100}$")
TIMEOUT_SECONDS = 20
MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 100_000


# ---------- the API key, in a Databricks secret scope ----------
def secret_key(source_name: str) -> str:
    return f"api_{get_settings().databricks_catalog}_{source_name}"


def save_key(source_name: str, value: str) -> None:
    client = databricks_service.get_workspace_client()
    try:
        client.secrets.create_scope(SCOPE)
    except ResourceAlreadyExists:
        pass
    client.secrets.put_secret(SCOPE, secret_key(source_name), string_value=value)


def load_key(source_name: str) -> str | None:
    try:
        value = databricks_service.get_workspace_client().secrets.get_secret(SCOPE, secret_key(source_name)).value
    except NotFound:
        return None
    return base64.b64decode(value).decode() if value else None


def delete_key(source_name: str) -> None:
    try:
        databricks_service.get_workspace_client().secrets.delete_secret(SCOPE, secret_key(source_name))
    except NotFound:
        pass


# ---------- calling the API safely ----------
def check_url(url: str) -> None:
    parts = urlsplit(url.strip())
    if parts.scheme != "https" or not parts.hostname:
        raise ValueError("Only https URLs are allowed.")
    if parts.username or parts.password:
        raise ValueError("Put credentials in the API key field, not in the URL.")
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as error:
        raise ValueError(f"Could not resolve {parts.hostname}.") from error
    for info in infos:
        if not ipaddress.ip_address(info[4][0].split("%")[0]).is_global:
            raise ValueError(f"{parts.hostname} is a private or internal address, so it is blocked.")


def auth_headers(header: str | None, key: str | None) -> dict:
    if not key:
        return {}
    header = (header or "Authorization").strip()
    if not HEADER_RE.match(header):
        raise ValueError("The header name may use letters, numbers and - only.")
    return {header: f"Bearer {key}" if header.lower() == "authorization" else key}


def fetch_json(url: str, headers: dict):
    check_url(url)
    try:
        with requests.get(url.strip(), headers=headers, timeout=TIMEOUT_SECONDS, stream=True,
                          allow_redirects=False) as response:
            if 300 <= response.status_code < 400:
                raise ValueError("The API redirected. Use the final URL directly.")
            if response.status_code >= 400:
                raise ValueError(f"The API answered HTTP {response.status_code}.")
            body = b""
            for chunk in response.iter_content(65536):
                body += chunk
                if len(body) > MAX_BYTES:
                    raise ValueError("The API response is larger than 10 MB.")
    except requests.RequestException as error:
        raise ValueError(f"Could not reach the API ({type(error).__name__}).") from error
    try:
        return json.loads(body)
    except ValueError as error:
        raise ValueError("The API did not return JSON.") from error


# ---------- JSON -> rows -> CSV ----------
def pick_records(node, path: str | None) -> list[dict]:
    for part in [p for p in (path or "").split(".") if p]:
        if isinstance(node, dict) and part in node:
            node = node[part]
        elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        else:
            raise ValueError(f'"{part}" was not found in the API response.')
    if isinstance(node, dict):
        node = [node]
    if not isinstance(node, list) or not all(isinstance(row, dict) for row in node):
        raise ValueError("The records path must point to a list of objects (or one object).")
    if len(node) > MAX_ROWS:
        raise ValueError(f"The API returned {len(node)} records; the limit is {MAX_ROWS}.")
    return node


def flatten(record: dict, prefix: str = "") -> dict:
    out = {}
    for key, value in record.items():
        if isinstance(value, dict) and value:
            out.update(flatten(value, f"{prefix}{key}_"))
            continue
        name = re.sub(r"[^0-9a-z_]", "_", f"{prefix}{key}".lower()).strip("_") or "col"
        out[name] = json.dumps(value) if isinstance(value, (list, dict)) else value
    return out


def to_csv(rows: list[dict]) -> bytes:
    columns = list(dict.fromkeys(name for row in rows for name in row))
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=columns, restval="")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode()


# ---------- the whole flow ----------
def fetch_to_landing(source_name: str, url: str, records_path: str = "", auth_header: str = "Authorization",
                     api_key: str | None = None, remember_key: bool = True) -> dict:
    if not SOURCE_RE.match(source_name):
        raise ValueError("Source name: lowercase letters, numbers and _ only, starting with a letter.")
    check_url(url)
    if api_key and remember_key:
        save_key(source_name, api_key)
    key = api_key or load_key(source_name)
    payload = fetch_json(url, {"Accept": "application/json", **auth_headers(auth_header, key)})
    rows = [flatten(row) for row in pick_records(payload, records_path)]
    if not rows:
        raise ValueError("The API returned no records.")
    record = upload_service.save_upload(to_csv(rows), f"{source_name}_api.csv", source_name)
    return {**record, "rows": len(rows), "used_saved_key": bool(key and not api_key)}
