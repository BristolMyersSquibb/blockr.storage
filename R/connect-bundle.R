# The files of a record's version on Posit Connect, which R writes and reads
# itself in pins' own format rather than through pins, since pins makes more
# calls to Connect, as the section Records as pins of The Connect backend has
# it (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.2).
# A version is a bundle of static content of the category `pin`, which holds
# the files of the bundle that `pins::pin_upload()` builds, but for the scripts
# and styles of pins' preview, so that `pins::pin_download()` reads every
# record that R saves.

# Writes the bundle of a version of the record `key` to `path`, as a gzipped
# tar archive of four files:
# - The file `<key>.json` holds the board's text `text`, the raw body of the
#   client's request, which R writes as it came, without reading it.
# - The file `data.txt` holds the metadata of the pin, which pins writes as
#   YAML, with the board's name `name` as the pin's title.
# - The file `index.html` is a page that names the record and links its file.
# - The file `manifest.json` makes the bundle static content of the category
#   `pin`.
write_bundle <- function(path, key, name, text) {

  dir <- tempfile("bundle-")
  dir.create(dir)
  on.exit(unlink(dir, recursive = TRUE), add = TRUE)

  file <- paste0(key, ".json")
  files <- c(file, "data.txt", "index.html", "manifest.json")

  writeBin(text, file.path(dir, file))
  yaml::write_yaml(pin_metadata(name, file.path(dir, file)),
                   file.path(dir, "data.txt"))
  writeLines(bundle_index(key, file), file.path(dir, "index.html"))
  writeLines(json_text(bundle_manifest(files)),
             file.path(dir, "manifest.json"))

  owd <- setwd(dir)
  on.exit(setwd(owd), add = TRUE, after = FALSE)

  # The internal tar warns if the user's id is too large for the format,
  # which it then replaces, as in containers, and pins silences it too.
  suppressWarnings(
    utils::tar(path, files, compression = "gzip", tar = "internal")
  )
}

# The metadata of the pin for the board's file at `path`, as
# `pins::pin_upload()` writes it into `data.txt`: the board's name `name` as
# the pin's title, the record tag, and the time of the save in UTC.
# Its `pin_hash` is the xxhash64 of the file that `digest::digest()` gives, as
# pins hashes a file.
pin_metadata <- function(name, path) {
  list(
    file = basename(path),
    file_size = as.integer(file.size(path)),
    pin_hash = digest::digest(file = path, algo = "xxhash64"),
    type = "file",
    title = name,
    description = NULL,
    tags = list(record_tag()),
    urls = NULL,
    created = format(Sys.time(), "%Y%m%dT%H%M%SZ", tz = "UTC"),
    api_version = 1L
  )
}

# The page that Connect serves for the pin, in place of pins' preview.
# A key that Connect takes holds only letters, digits, periods, hyphens and
# underscores, none of which HTML needs to escape.
bundle_index <- function(key, file) {
  c(
    "<!DOCTYPE html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\">",
    paste0("<title>", key, "</title>"),
    "</head>",
    "<body>",
    paste0("<h1>", key, "</h1>"),
    paste0(
      "<p>A workflow that blockr.storage saved, as the board ",
      "<a href=\"", file, "\">", file, "</a>.</p>"
    ),
    "</body>",
    "</html>"
  )
}

# The manifest of the bundle, which makes it static content of the category
# `pin`, as pins writes it.
bundle_manifest <- function(files) {
  list(
    version = 1L,
    metadata = list(
      appmode = "static",
      primary_html = "index.html",
      content_category = "pin"
    ),
    files = I(files)
  )
}

# The metadata of a version from the text of its `data.txt`, or `NULL` if
# the text is no YAML object.
read_pin_metadata <- function(text) {

  meta <- tryCatch(
    yaml::yaml.load(text, eval.expr = FALSE),
    error = function(e) NULL
  )

  if (is.list(meta) && !is.null(names(meta))) meta
}

# The time of the save that the pin's metadata `meta` gives in `created`, as
# pins writes it, in UTC, such as `20261204T143207Z`, or `NA` if it gives
# none.
pin_created <- function(meta) {

  created <- meta[["created"]]

  if (!is_text(created)) {
    return(.POSIXct(NA_real_, tz = "UTC"))
  }

  as.POSIXct(created, format = "%Y%m%dT%H%M%SZ", tz = "UTC")
}

# Whether the pin's metadata `meta` is that of a record: the version carries
# the record tag, and holds one file, whose name leads to no other path, and
# the time of its save.
holds_board <- function(meta) {
  record_tag() %in% meta[["tags"]] &&
    is_text(meta[["file"]]) &&
    is_pin_name(meta[["file"]]) &&
    !is.na(pin_created(meta))
}
