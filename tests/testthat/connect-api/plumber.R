# An API that the recording of blockr.storage's fixtures deploys to Posit
# Connect, since only content that runs on Connect can exchange a visitor's
# session token for a key (see helper-connect.R).
# It makes the calls that blockr.storage makes on Connect, on the content's
# own key, and returns each of Connect's replies with its status and the text
# of its JSON, so that no reading and writing of the JSON changes it.

# Calls Connect's API at the path of `...`, on the content's own key or on
# `key`, with the form `form` as the body where given.
connect_call <- function(..., form = NULL,
                         key = Sys.getenv("CONNECT_API_KEY")) {

  req <- httr2::request(Sys.getenv("CONNECT_SERVER"))
  req <- httr2::req_url_path_append(req, "__api__", ...)
  req <- httr2::req_headers(req, Authorization = paste("Key", key))
  req <- httr2::req_error(req, is_error = function(resp) FALSE)

  if (!is.null(form)) {
    req <- httr2::req_body_form(req, !!!form)
  }

  resp <- httr2::req_perform(req)

  list(
    status = httr2::resp_status(resp),
    body = if (httr2::resp_has_body(resp)) httr2::resp_body_string(resp) else ""
  )
}

#* Lists the integrations that Connect associates with the content
#* @get /associations
#* @serializer unboxedJSON
function() {
  connect_call(
    "v1", "content", Sys.getenv("CONNECT_CONTENT_GUID"),
    "oauth", "integrations", "associations"
  )
}

# The exchange gives Connect's reply with the key replaced, beside the name of
# the user whom the key names, which recording checks.
# With `tamper` set, the API alters the token's signature, so that Connect
# refuses the token.

#* Exchanges the session token of the call for a key, as blockr.storage does
#* @param audience The GUID of the integration that the exchange names
#* @param tamper Where set, the API alters the token's signature
#* @get /exchange
#* @serializer unboxedJSON
function(req, audience = "", tamper = "") {

  token <- req$HTTP_POSIT_CONNECT_USER_SESSION_TOKEN

  if (is.null(token)) {
    token <- ""
  }

  if (nzchar(tamper)) {
    token <- paste0(
      substr(token, 1L, nchar(token) - 2L),
      if (endsWith(token, "AA")) "BB" else "AA"
    )
  }

  res <- connect_call(
    "v1", "oauth", "integrations", "credentials",
    form = list(
      grant_type = "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token_type = "urn:posit:connect:user-session-token",
      subject_token = token,
      requested_token_type = "urn:posit:connect:api-key",
      audience = if (nzchar(audience)) audience
    )
  )

  user <- ""
  key <- if (res$status == 200L) jsonlite::parse_json(res$body)$access_token

  if (is.character(key) && nzchar(key)) {

    me <- connect_call("v1", "user", key = key)

    if (me$status == 200L) {
      user <- jsonlite::parse_json(me$body)$username
    }

    res$body <- gsub(key, "visitor-key", res$body, fixed = TRUE)
  }

  list(exchange = res, user = user)
}
