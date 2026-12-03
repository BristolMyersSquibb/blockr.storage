# The blockr options of blockr.storage, which R reads and checks once, as
# `serve()` builds the app, through the plugin's method of `plugin_requests()`,
# after the section Choosing the backend of The storage API
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).
# They come as a list of the service's URL in `url`, which is `NULL` where R
# serves pins, the pins folder in `folder` and the Connect tag in `tag`.
# Nothing is guessed: R refuses a value that it would not use, so that a
# setting that would do nothing stops the app rather than being ignored.
# Nothing reads the blockr options of blockr.session, such as
# `session_mgmt_backend` and `session_connect_tag`.
storage_options <- function() {

  backend <- blockr_option("storage_backend", "pins")
  folder <- blockr_option("storage_folder", NULL)
  tag <- blockr_option("storage_tag", NULL)

  if (!is_text(backend) ||
        !(identical(backend, "pins") || is_service_url(backend))) {
    blockr_abort(
      "The blockr option `storage_backend` is \"pins\" or the URL of a ",
      "service that speaks the storage API, such as ",
      "\"https://example.com/storage\" or \"/storage\".",
      class = "storage_backend_invalid"
    )
  }

  url <- if (!identical(backend, "pins")) backend

  if (not_null(folder) && !is_text(folder)) {
    blockr_abort(
      "The blockr option `storage_folder` is the path of a folder.",
      class = "storage_folder_invalid"
    )
  }

  if (not_null(folder) && not_null(url)) {
    blockr_abort(
      "The blockr option `storage_folder` names a pins folder for R to ",
      "serve, while `storage_backend` names a service, so R serves none.",
      class = "storage_folder_invalid"
    )
  }

  if (not_null(tag) && !is_text(tag)) {
    blockr_abort(
      "The blockr option `storage_tag` is the name of a Connect tag.",
      class = "storage_tag_invalid"
    )
  }

  if (not_null(tag)) {

    reason <- if (not_null(url)) {
      "`storage_backend` names a service"
    } else if (not_null(folder)) {
      "`storage_folder` names a pins folder"
    } else if (!on_connect()) {
      "R runs off Posit Connect"
    }

    if (not_null(reason)) {
      blockr_abort(
        "The blockr option `storage_tag` names a Connect tag for the ",
        "records that R serves on Posit Connect, but R serves none there, ",
        "since {reason}.",
        class = "storage_tag_invalid"
      )
    }
  }

  list(url = url, folder = folder, tag = tag)
}

# Whether `x` is a string that is not empty.
is_text <- function(x) {
  is_string(x) && !is.na(x) && nzchar(x)
}

# Whether `x` is the URL of a service, as the client of the storage API takes
# it: an absolute URL whose scheme is http or https, or a path on the app's
# own server, which starts with a slash.
# Any other string, such as "pin", names no service.
is_service_url <- function(x) {
  grepl("^(https?://[^/?#]+|/)", x, ignore.case = TRUE)
}

# Whether R runs on Posit Connect, which sets the environment variable
# `POSIT_PRODUCT` to "CONNECT" for the content that it runs, and did so with
# `RSTUDIO_PRODUCT` before its release 2025.02.
on_connect <- function() {
  "CONNECT" %in% Sys.getenv(c("POSIT_PRODUCT", "RSTUDIO_PRODUCT"))
}
