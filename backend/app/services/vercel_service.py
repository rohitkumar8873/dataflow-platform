"""Deploy the showcase website to the user's own Vercel account.

The Vercel token lives in the Databricks secret scope (like the GitHub token): it is never stored in our tables,
returned to the browser or logged. Files are uploaded with Vercel's file API, then one production deployment
references them by SHA-1. Vercel's Hobby plan is free for personal, non-commercial use; its limits can change.
"""
import hashlib
import time

import requests

from app.services import github_service, showcase_service, showcase_site

API = "https://api.vercel.com"  # fixed host: user input never chooses where we connect
TIMEOUT_SECONDS = 60
WAIT_SECONDS = 45


def _call(method: str, path: str, token: str, ok=(200, 201), **kwargs) -> dict:
    headers = {"Authorization": f"Bearer {token}", **kwargs.pop("headers", {})}
    try:
        response = requests.request(method, f"{API}{path}", headers=headers, timeout=TIMEOUT_SECONDS, **kwargs)
    except requests.RequestException as error:
        raise ValueError(f"Could not reach Vercel ({type(error).__name__}).") from error
    if response.status_code in ok:
        return response.json() if response.content else {}
    if response.status_code in (401, 403):
        raise ValueError("Vercel rejected the token (expired, wrong, or without access to this scope).")
    message = ""
    try:
        message = str((response.json().get("error") or {}).get("message", ""))[:200]
    except (ValueError, AttributeError):
        pass
    raise ValueError(f"Vercel answered HTTP {response.status_code}. {message}".strip())


def connect(token: str, project: str) -> dict:
    token, project = token.strip(), showcase_service.check_vercel_name(project)
    if not token:
        raise ValueError("Paste a Vercel token.")
    user = _call("GET", "/v2/user", token).get("user") or {}
    github_service._put("vercel_token", token)  # same per-catalog secret scope as the GitHub token
    showcase_service.set_vercel(project=project)
    return {"connected": True, "project": project, "account": user.get("username") or ""}


def status() -> dict:
    data = showcase_service.load()
    return {"connected": bool(github_service._get("vercel_token")), "project": data["vercel_project"],
            "last_url": data["last_url"]}


def disconnect() -> dict:
    github_service._delete("vercel_token")
    return {**status(), "connected": False}


def _upload(token: str, content: bytes) -> str:
    digest = hashlib.sha1(content).hexdigest()  # noqa: S324 - Vercel's file API names files by SHA-1
    _call("POST", "/v2/files", token, data=content,
          headers={"Content-Type": "application/octet-stream", "x-vercel-digest": digest})
    return digest


def deploy(project: str | None = None, api_url: str = "") -> dict:
    token = github_service._get("vercel_token")
    if not token:
        raise ValueError("Connect Vercel first: paste a token and a project name.")
    data = showcase_service.load()
    project = showcase_service.check_vercel_name(project or data["vercel_project"])
    files = showcase_site.site_files(api_url)
    refs = [{"file": path, "sha": _upload(token, content), "size": len(content)} for path, content in files.items()]
    created = _call("POST", "/v13/deployments?skipAutoDetectionConfirmation=1", token, json={
        "name": project, "project": project, "target": "production", "files": refs,
        "projectSettings": {"framework": None, "buildCommand": None, "outputDirectory": None},
    })
    deployment_id, state = created.get("id"), created.get("readyState")
    waited = 0
    while state not in ("READY", "ERROR", "CANCELED") and waited < WAIT_SECONDS:
        time.sleep(3)
        waited += 3
        created = _call("GET", f"/v13/deployments/{deployment_id}", token)
        state = created.get("readyState")
    if state == "ERROR":
        raise ValueError(f"Vercel could not build the site: {created.get('errorMessage') or 'see the Vercel dashboard'}.")
    # The production address (<project>.vercel.app) is public; the per-deployment URL may ask for a Vercel login.
    aliases = [a for a in created.get("alias") or [] if isinstance(a, str)]
    url = f"https://{aliases[0]}" if aliases else f"https://{project}.vercel.app"
    showcase_service.set_vercel(project=project, last_url=url)
    return {"url": url, "state": state, "files": len(files), "deployment_id": deployment_id,
            "note": "" if state == "READY" else "Vercel is still finishing. Open the link in a minute."}
