# An API that the recording of blockr.storage's fixtures deploys to Posit
# Connect, since only content that runs on Connect can exchange a visitor's
# session token for a key (see helper-connect.R).
# It makes the calls that blockr.storage makes on Connect, on the content's
# own key, and returns Connect's replies.
import json
import os
import urllib.error
import urllib.parse
import urllib.request

from flask import Flask, jsonify, request

app = Flask(__name__)
app.json.sort_keys = False


def connect_call(method, path, form=None, key=None):
    """Calls Connect's API, and gives its status and the JSON of its reply.

    The call is on the content's own key, or else on the key that `key` gives.
    The body is None where Connect sent none.
    """
    url = os.environ["CONNECT_SERVER"].rstrip("/") + "/__api__/" + path
    headers = {"Authorization": "Key " + (key or os.environ["CONNECT_API_KEY"])}
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            status, text = resp.status, resp.read()
    except urllib.error.HTTPError as err:
        status, text = err.code, err.read()
    return {"status": status, "body": json.loads(text) if text else None}


@app.get("/associations")
def associations():
    """Lists the integrations that Connect associates with the content."""
    guid = os.environ["CONNECT_CONTENT_GUID"]
    path = "v1/content/" + guid + "/oauth/integrations/associations"
    return jsonify(connect_call("GET", path))


@app.get("/exchange")
def exchange():
    """Exchanges the session token of the call for a key, as R does.

    The query may name the integration in `audience`, and with `tamper` set,
    the API alters the token's signature, so that Connect refuses it.
    The reply holds Connect's reply to the exchange in `exchange`, with the
    key replaced, and the name of the user whom the key names in `user`.
    """
    token = request.headers.get("Posit-Connect-User-Session-Token", "")
    if request.args.get("tamper"):
        token = token[:-2] + ("BB" if token.endswith("AA") else "AA")
    form = {
        "grant_type": "urn:ietf:params:oauth:grant-type:token-exchange",
        "subject_token_type": "urn:posit:connect:user-session-token",
        "subject_token": token,
        "requested_token_type": "urn:posit:connect:api-key",
    }
    if request.args.get("audience"):
        form["audience"] = request.args["audience"]
    res = connect_call("POST", "v1/oauth/integrations/credentials", form=form)
    body = res["body"]
    user = None
    if res["status"] == 200 and body.get("access_token"):
        me = connect_call("GET", "v1/user", key=body["access_token"])
        user = me["body"].get("username") if me["status"] == 200 else None
        body["access_token"] = "visitor-key"
    return jsonify(exchange=res, user=user)
