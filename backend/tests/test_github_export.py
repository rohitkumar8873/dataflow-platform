import base64
import json

import pytest
from databricks.sdk.errors import NotFound

from app.services import github_service as gh


class FakeSecrets:
    def __init__(self):
        self.store = {}

    def create_scope(self, scope):
        pass

    def put_secret(self, scope, key, string_value):
        self.store[key] = string_value

    def get_secret(self, scope, key):
        if key not in self.store:
            raise NotFound("none")
        return type("R", (), {"value": base64.b64encode(self.store[key].encode()).decode()})()

    def delete_secret(self, scope, key):
        self.store.pop(key, None)


class FakeResponse:
    def __init__(self, status, body):
        self.status_code, self._body = status, body
        self.content = json.dumps(body).encode()

    def json(self):
        return self._body


@pytest.fixture
def github(monkeypatch):
    secrets = FakeSecrets()
    monkeypatch.setattr(gh.databricks_service, "get_workspace_client", lambda: type("C", (), {"secrets": secrets})())
    monkeypatch.setattr(gh, "get_settings", lambda: type("S", (), {"databricks_catalog": "rohit_demo"})())
    monkeypatch.setattr(gh.project_service, "build_files", lambda: {"README.md": "hi", "configs/a.json": "{}"})
    calls, state = [], {"push": True, "branch_exists": False}

    def request(method, url, json=None, headers=None, timeout=None):
        calls.append((method, url.replace(gh.API, ""), json, headers))
        path = url.replace(gh.API, "")
        if headers["Authorization"] != "Bearer ghp_fake":
            return FakeResponse(401, {"message": "Bad credentials"})
        if method == "GET" and path == "/repos/rohit/configs":
            return FakeResponse(200, {"default_branch": "main", "permissions": {"push": state["push"]}})
        if path.endswith("/git/ref/heads/main"):
            return FakeResponse(200, {"object": {"sha": "base1"}})
        if path.endswith("/git/commits/base1"):
            return FakeResponse(200, {"tree": {"sha": "tree1"}})
        if path.endswith("/git/trees"):
            return FakeResponse(201, {"sha": "tree2"})
        if path.endswith("/git/commits"):
            return FakeResponse(201, {"sha": "commit2"})
        if method == "PATCH":
            return FakeResponse(200, {}) if state["branch_exists"] else FakeResponse(422, {"message": "Reference does not exist"})
        if method == "POST" and path.endswith("/git/refs"):
            return FakeResponse(201, {})
        return FakeResponse(404, {})

    monkeypatch.setattr(gh.requests, "request", request)
    return secrets, calls, state


def test_connect_stores_token_and_repo_in_the_secret_scope(github):
    secrets, _, _ = github
    assert gh.connect("rohit/configs", "ghp_fake") == {"connected": True, "repo": "rohit/configs"}
    assert secrets.store == {"github_token_rohit_demo": "ghp_fake", "github_repo_rohit_demo": "rohit/configs"}
    assert gh.status() == {"connected": True, "repo": "rohit/configs"}


def test_read_only_token_is_refused(github):
    secrets, _, state = github
    state["push"] = False
    with pytest.raises(ValueError, match="not write"):
        gh.connect("rohit/configs", "ghp_fake")
    assert secrets.store == {}


def test_wrong_token_and_bad_repo_names(github):
    with pytest.raises(ValueError, match="rejected the token"):
        gh.connect("rohit/configs", "ghp_wrong")
    with pytest.raises(ValueError, match="owner/name"):
        gh.connect("https://evil.example/x", "ghp_fake")


def test_push_makes_one_commit_on_the_export_branch_never_main(github):
    _, calls, _ = github
    gh.connect("rohit/configs", "ghp_fake")
    out = gh.push()
    assert out["branch"] == "dataflow-export" and out["files"] == 2
    assert out["compare_url"] == "https://github.com/rohit/configs/compare/main...dataflow-export?expand=1"
    tree = next(body for method, path, body, _ in calls if path.endswith("/git/trees"))
    assert {item["path"] for item in tree["tree"]} == {"dataflow/README.md", "dataflow/configs/a.json"}
    created = next(body for method, path, body, _ in calls if path.endswith("/git/refs"))
    assert created == {"ref": "refs/heads/dataflow-export", "sha": "commit2"}
    assert not any("heads/main" in path for method, path, _, _ in calls if method in ("PATCH", "POST"))
    assert "ghp_fake" not in json.dumps(out)


def test_push_needs_a_connection_and_disconnect_forgets(github):
    with pytest.raises(ValueError, match="Connect a GitHub repository first"):
        gh.push()
    gh.connect("rohit/configs", "ghp_fake")
    assert gh.disconnect() == {"connected": False, "repo": None}
    assert gh.status() == {"connected": False, "repo": None}


@pytest.mark.parametrize("given", ["rohit/configs", "https://github.com/rohit/configs", "github.com/rohit/configs.git",
                                   "https://www.github.com/rohit/configs/"])
def test_repo_url_forms_are_accepted(given):
    assert gh.check_repo(given) == "rohit/configs"


@pytest.mark.parametrize("given", ["https://gitlab.com/rohit/configs", "https://github.com.evil.io/rohit/configs"])
def test_other_hosts_are_refused(given):
    with pytest.raises(ValueError, match="owner/name"):
        gh.check_repo(given)
