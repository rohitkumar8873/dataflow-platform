"""Push the DataFlow project (same files as "Download project") to the user's GitHub repo.

The GitHub token lives in the Databricks secret scope, never in our tables, the browser or logs.
Every push is ONE commit on the branch `dataflow-export`, based on the repo's default branch:
the user reviews it on GitHub and merges it. DataFlow never writes to main.
"""
import base64
import re

import requests
from databricks.sdk.errors import NotFound, ResourceAlreadyExists

from app.core.config import get_settings
from app.services import databricks_service, project_service

API = "https://api.github.com"  # fixed host: user input never chooses where we connect
SCOPE = "dataflow"
BRANCH = "dataflow-export"
REPO_RE = re.compile(r"^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$")
TIMEOUT_SECONDS = 30


# ---------- token + repo in the Databricks secret scope (per catalog) ----------
def _key(name: str) -> str:
    return f"github_{name}_{get_settings().databricks_catalog}"


def _put(name: str, value: str) -> None:
    client = databricks_service.get_workspace_client()
    try:
        client.secrets.create_scope(SCOPE)
    except ResourceAlreadyExists:
        pass
    client.secrets.put_secret(SCOPE, _key(name), string_value=value)


def _get(name: str) -> str | None:
    try:
        value = databricks_service.get_workspace_client().secrets.get_secret(SCOPE, _key(name)).value
    except NotFound:
        return None
    return base64.b64decode(value).decode() if value else None


def _delete(name: str) -> None:
    try:
        databricks_service.get_workspace_client().secrets.delete_secret(SCOPE, _key(name))
    except NotFound:
        pass


# ---------- GitHub REST calls ----------
def _call(method: str, path: str, token: str, body: dict | None = None, ok=(200, 201)) -> dict:
    try:
        response = requests.request(
            method, f"{API}{path}", json=body, timeout=TIMEOUT_SECONDS,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                     "X-GitHub-Api-Version": "2022-11-28"},
        )
    except requests.RequestException as error:
        raise ValueError(f"Could not reach GitHub ({type(error).__name__}).") from error
    if response.status_code in ok:
        return response.json() if response.content else {}
    if response.status_code == 401:
        raise ValueError("GitHub rejected the token (expired or wrong).")
    if response.status_code in (403, 404):
        raise ValueError("The token can't reach this repository. It needs access to this repo with Contents: read and write.")
    message = ""
    try:
        message = str(response.json().get("message", ""))[:200]
    except ValueError:
        pass
    raise ValueError(f"GitHub answered HTTP {response.status_code}. {message}".strip())


def check_repo(repo: str) -> str:
    """Accepts owner/name or a github.com URL (https://github.com/owner/name[.git])."""
    repo = re.sub(r"^(https?://)?(www\.)?github\.com/", "", repo.strip(), flags=re.I)
    repo = repo.removesuffix(".git").strip("/")
    if not REPO_RE.match(repo):
        raise ValueError("Repository must look like owner/name, e.g. rohit/dataflow-configs.")
    return repo


def connect(repo: str, token: str) -> dict:
    repo = check_repo(repo)
    if not token.strip():
        raise ValueError("Paste a GitHub token.")
    info = _call("GET", f"/repos/{repo}", token.strip())
    if not info.get("permissions", {}).get("push"):
        raise ValueError("The token can read this repository but not write to it. Give it Contents: read and write.")
    _put("token", token.strip())
    _put("repo", repo)
    return {"connected": True, "repo": repo}


def status() -> dict:
    repo = _get("repo")
    return {"connected": bool(repo and _get("token")), "repo": repo}


def disconnect() -> dict:
    _delete("token")
    _delete("repo")
    return {"connected": False, "repo": None}


def push(message: str | None = None) -> dict:
    repo, token = _get("repo"), _get("token")
    if not (repo and token):
        raise ValueError("Connect a GitHub repository first.")
    files = project_service.build_files()  # same files as Download project (already scanned for tokens)
    folder = "dataflow"

    default = _call("GET", f"/repos/{repo}", token)["default_branch"]
    try:
        base_sha = _call("GET", f"/repos/{repo}/git/ref/heads/{default}", token)["object"]["sha"]
    except ValueError as error:
        raise ValueError(f"{error} If the repository is empty, add a README on GitHub first.") from error
    base_tree = _call("GET", f"/repos/{repo}/git/commits/{base_sha}", token)["tree"]["sha"]
    tree = _call("POST", f"/repos/{repo}/git/trees", token, {
        "base_tree": base_tree,
        "tree": [{"path": f"{folder}/{path}", "mode": "100644", "type": "blob", "content": text}
                 for path, text in files.items()],
    })["sha"]
    commit = _call("POST", f"/repos/{repo}/git/commits", token, {
        "message": message or f"DataFlow export: {get_settings().databricks_catalog}",
        "tree": tree, "parents": [base_sha],
    })["sha"]
    try:  # move our own branch; it is always rebuilt on top of the default branch
        _call("PATCH", f"/repos/{repo}/git/refs/heads/{BRANCH}", token, {"sha": commit, "force": True})
    except ValueError:
        _call("POST", f"/repos/{repo}/git/refs", token, {"ref": f"refs/heads/{BRANCH}", "sha": commit})
    return {
        "repo": repo, "branch": BRANCH, "files": len(files), "commit": commit,
        "compare_url": f"https://github.com/{repo}/compare/{default}...{BRANCH}?expand=1",
    }
