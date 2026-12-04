# The blockr options of blockr.storage, which R reads and checks once, as
# `serve()` builds the app, through the plugin's method of `plugin_requests()`,
# after the section Choosing the backend of The storage API
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# They come as a list of the service's URL in `url`, which is `NULL` where R
# serves pins, the pins backend in `pins` and the Connect tag in `tag`.
# The pins backend is a pins folder board, `"connect"` for Connect's pins on
# the visitor's own key, or `NULL` for `pins::board_local()` off Connect.
# Nothing is guessed: where R runs decides only what R refuses, and R refuses
# a value that it would not use, so that a setting that would do nothing stops
# the app rather than being ignored.
storage_options <- function() {

  backend <- blockr_option("storage_backend", "pins")
  pins <- blockr_option("pins_backend", NULL)
  tag <- blockr_option("storage_tag", NULL)

  if (!is_text(backend) ||
        !(identical(backend, "pins") || is_service_url(backend))) {
    blockr_abort(
      "The blockr option `storage_backend` is \"pins\" or the URL of a ",
      "service that speaks the storage API, an absolute URL such as ",
      "\"https://example.com/storage\".",
      class = "storage_backend_invalid"
    )
  }

  url <- if (!identical(backend, "pins")) backend

  check_pins_backend(pins, url)

  if (not_null(tag) && !is_text(tag)) {
    blockr_abort(
      "The blockr option `storage_tag` is the name of a Connect tag.",
      class = "storage_tag_invalid"
    )
  }

  if (not_null(tag) && !identical(pins, "connect")) {
    blockr_abort(
      "The blockr option `storage_tag` names a Connect tag for the records ",
      "that R serves on Posit Connect, which it does only where the blockr ",
      "option `pins_backend` is \"connect\".",
      class = "storage_tag_invalid"
    )
  }

  list(url = url, pins = pins, tag = tag)
}

# Checks the pins backend `pins`, beside the service's URL `url`: a pins folder
# board, such as `pins::board_folder()` gives, wherever R runs, or
# `"connect"` on Connect, or `NULL` off Connect, while R refuses any pins
# backend beside a service.
check_pins_backend <- function(pins, url) {

  if (not_null(pins) && !identical(pins, "connect") &&
        !inherits(pins, "pins_board_folder")) {
    blockr_abort(
      "The blockr option `pins_backend` is \"connect\", for Connect's pins on ",
      "the visitor's own key, or a pins folder board, such as ",
      "`pins::board_folder()` gives.",
      class = "pins_backend_invalid"
    )
  }

  if (not_null(pins) && not_null(url)) {
    blockr_abort(
      "The blockr option `pins_backend` names a pins backend for R to serve, ",
      "while `storage_backend` names a service, so R serves none.",
      class = "pins_backend_invalid"
    )
  }

  if (identical(pins, "connect") && !on_connect()) {
    blockr_abort(
      "The blockr option `pins_backend` is \"connect\", for Connect's pins ",
      "on the visitor's own key, while R runs off Posit Connect.",
      class = "pins_backend_invalid"
    )
  }

  if (is.null(pins) && is.null(url) && on_connect()) {
    blockr_abort(
      "On Posit Connect, the blockr option `pins_backend` names the pins ",
      "backend: \"connect\", for Connect's pins on the visitor's own key, or ",
      "a pins folder board, such as `pins::board_folder()` gives.",
      class = "pins_backend_invalid"
    )
  }

  invisible(pins)
}

# Whether `x` is a string that is not empty.
is_text <- function(x) {
  is_string(x) && !is.na(x) && nzchar(x)
}

# Whether `x` is the URL of a service: an absolute URL whose scheme is http or
# https.
# Any other string, such as "pin" or "/storage", names no service.
is_service_url <- function(x) {
  grepl("^https?://[^/?#]+", x, ignore.case = TRUE)
}

# Whether R runs on Posit Connect, which sets the environment variable
# `POSIT_PRODUCT` to "CONNECT" for the content that it runs, and did so with
# `RSTUDIO_PRODUCT` before its release 2025.02.
on_connect <- function() {
  "CONNECT" %in% Sys.getenv(c("POSIT_PRODUCT", "RSTUDIO_PRODUCT"))
}
