# The keys of records, which R makes by one rule on each of its backends, as
# the section Serving the API from R of The storage API gives it
# (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.1).

# The key that R makes from a name, such as the board's or a file's:
# 1. It turns the name to lower case and drops its accents.
# 2. It turns every run of characters other than the letters a to z, digits
#    and underscores into one hyphen.
# 3. It trims hyphens from the key's ends.
# 4. It falls back to "workflow" where nothing is left.
# So "Sales review" gives "sales-review", and "sales-review (1)" gives
# "sales-review-1".
# Accents go through ICU's transform Latin-ASCII, which gives the same key on
# every platform and in every locale, as iconv()'s transliteration does not:
# in the C locale, glibc's turns "e" with an acute accent into "?".
key_from_name <- function(name) {

  key <- stringi::stri_trans_general(
    stringi::stri_trans_tolower(name),
    "Latin-ASCII"
  )
  key <- gsub("[^a-z0-9_]+", "-", key)
  key <- gsub("^-+|-+$", "", key)

  if (nzchar(key)) key else "workflow"
}

# The key, or where `taken()` says that the key is taken, the key with `-2`,
# `-3` and on appended, whichever comes first that is free.
# A backend that takes keys of at most `max_length` characters gets the key
# cut so that its suffix fits, without hyphens at the cut.
free_key <- function(key, taken, max_length = NULL) {

  free <- fit_key(key, "", max_length)
  n <- 1L

  while (taken(free)) {
    n <- n + 1L
    free <- fit_key(key, paste0("-", n), max_length)
  }

  free
}

fit_key <- function(key, suffix, max_length) {

  if (not_null(max_length)) {
    key <- sub("-+$", "", substr(key, 1L, max_length - nchar(suffix)))
  }

  paste0(key, suffix)
}

# Whether `x`, a string, names a folder of its own inside the folder that pins
# builds the path in: a pin's folder inside the board's folder, from a key, or
# a version's folder inside the pin's folder, from a version.
# The names that are empty, `.` or `..`, or that hold a slash or a backslash,
# lead pins to another folder, which it then deletes without a check.
is_pin_name <- function(x) {
  nzchar(x) && !x %in% c(".", "..") && !grepl("[/\\\\]", x)
}
