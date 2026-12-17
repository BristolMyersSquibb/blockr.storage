# Record storage

Record storage, the storage plugin of blockr.storage, saves boards as
records and opens them again. A record keeps every version of its board
that a user saved, under a key that the user picks. The plugin’s
controls call a record a workflow, and so does this guide.

The plugin keeps its workflows in a backend. R can keep them as pins on
Posit Connect, under each visitor’s own account, or in a pins folder
that every visitor of the app shares. A deployment can also run a
service of its own, which keeps the workflows elsewhere, such as in a
database.

The first part of this guide is for the people who save and open
workflows in an app. The second part, [Deploying the
plugin](#deploying-the-plugin), is for those who deploy an app, and says
how a deployment sets up each backend.

## The controls

In an app with the dock, the plugin’s controls sit in the navbar, right
after the board’s name. In an app with core’s basic frontend, they sit
on the toolbar, before Undo and Redo. From left to right, they are:

- **The workflows menu**, “Open”, lists the ten workflows that were
  saved last, other than the open one, and opens the one that the user
  picks. Each row shows the name of the workflow’s board, with a line
  below that gives the workflow’s key and how long ago it was saved.
  Below the workflows, “All workflows…” opens the dialog “All
  workflows”. “New workflow” starts again from the app’s opening board,
  and “New in a new tab” does the same in a new tab of the browser.
- **The drafts button**, such as “2 drafts”, shows only while drafts of
  unsaved work from an earlier session wait ([Drafts](#drafts)).
- **The save status** says “Not saved” before the first save, “Saving…”
  while a save runs, and then how long ago the open version was saved,
  such as “5 mins ago”. It says “Saved as draft” once the browser keeps
  the unsaved work, and “Read-only” if the user may open workflows but
  not save them ([Without a backend](#without-a-backend)). While a
  workflow is open, the status’s tooltip gives the workflow’s key and
  the time of the save, as `sales-review · Saved at 14:32`.
- **The Save menu** holds “Save…” alone before the first save. After the
  first save, it holds Save, “Save as new workflow…”, Download, “Version
  history” and “Share…”. Download saves the open version to a JSON file.
  “Version history” lists the last three versions, each by how long ago
  it was saved, and marks the open version “(Current)”. Its last row,
  “All versions…”, opens a dialog of every version of the open workflow.
  “Share…” lets the user share the workflow with others ([The sharing
  settings](#the-sharing-settings)).
- **The avatar** shows the initials of the user who signed in, with the
  user’s name as its tooltip. It shows on Posit Connect and with a
  service that knows who the user is, but not with a pins folder, which
  does not know who the user is.

The shortcuts Ctrl+S and Ctrl+Shift+S run Save and “Save as new
workflow…”, or Cmd+S and Cmd+Shift+S on a Mac. They do not work while
the cursor is in a text field, or while their control is greyed out.

The controls show a workflow of another user with its owner before its
key, as `jane/q3-cohorts`.

## Saving

At the first save, Save opens the dialog “Choose a workflow ID”, which
asks for the workflow’s key in the field “Workflow ID”. The field
suggests a key that the backend makes from the board’s name, such as
`sales-review` for the board “Sales review”. The user may keep that key
or type another. If the user has a workflow with the key already, the
dialog says so, and its Save stays greyed out. If the backend does not
take the key, the dialog stays open and shows why.

The key names the workflow from then on, in the URL and in every link to
the workflow, and it never changes. The board’s name is something else:
the user may rename the board at any time, and the workflow keeps its
key. At each save, the plugin keeps the board’s name with the workflow,
and the workflows menu and the dialog “All workflows” show each workflow
by that name. Two workflows may hold boards of the same name, as after
“Save as new workflow…”, and their keys tell them apart.

After the first save, Save adds a version to the open workflow. If the
board has not changed since it opened or was last saved, Save does not
add a version, and a notification says “No changes to save”.

“Save as new workflow…” saves the board as a new workflow, under a key
that the user picks. It suggests the open workflow’s key with `-copy`
added, such as `sales-review-copy`. The board stays on the page, and the
new workflow is the open one from then on. The workflow that was open
before stays as it was.

A user saves to a workflow of another user only if its owner lets them
edit it ([The sharing settings](#the-sharing-settings)). Otherwise Save
opens the same dialog as “Save as new workflow…”, with a line that says
that the user may open the workflow but not save to it. The user then
saves a copy of their own. If someone deleted the workflow after it
opened, Save asks for a key as well, with a line that says so, and
creates a new workflow.

While a save runs, the controls that save or open a board are greyed
out. If a save fails, the workflow stays as it was, and a notification
says why. A backend may also refuse the board’s name, as Connect refuses
a name shorter than 3 characters, such as “Q3”. The save then fails, and
its message says which names the backend takes.

## Opening and New

A row of the workflows menu opens its workflow in place of the board on
the page, and the page does not reload. A row of the version history
opens that version. The board that was open goes, together with its
unsaved work. A draft keeps that work, unless the app turns drafts off
([Drafts](#drafts)). If a workflow does not open, the board on the page
stays, and a notification says why.

“New workflow” opens the app’s opening board, the board that the page
shows when its URL does not name a workflow. No workflow holds that
board, so Save asks for a key the first time the user saves it. “New in
a new tab” opens the app in a new tab of the browser, without a
workflow.

## The URL

The page’s URL names the open workflow in three query parameters: `id`
holds its key, `user` its owner and `version` its version. The URL names
`version` only once the user has picked a version, and the plugin drops
`version` from the URL at the next save that adds a version. The plugin
changes the URL as each workflow opens and after each save.

So the URL is a link to the open workflow. The user can send the URL to
someone else. If that person may open the workflow, the link opens it
for them too ([The sharing settings](#the-sharing-settings)). If the
user reloads the page, or opens a bookmark of the URL, the plugin opens
the same workflow again.

If a URL does not name an owner, the plugin opens the user’s own
workflow with the key in `id`. Once that workflow opens, the plugin adds
the user to the URL as the owner.

If the workflow that the URL names does not open, as after someone
deleted it, the page shows the app’s opening board, and a notification
says why. Save then asks for a key, so that the plugin does not save the
opening board to that workflow.

The plugin replaces the URL in place, so the browser’s Back button
leaves the app rather than opening the workflow that was open before.
The plugin keeps the other query parameters of the URL, such as the
dock’s `view`, which names the view that the dock shows.

## The dialogs

### All workflows

“All workflows…” opens the dialog “All workflows”, which lists every
workflow that the user may open, the latest save first. The search field
filters them by the names of their boards, their keys and their owners,
and ignores case and accents. Each row shows the name of the workflow’s
board, with the workflow’s key below it, and how long ago it was saved.
Each row also holds these buttons:

- Load opens the workflow in place of the board on the page, and closes
  the dialog.
- “Open in a new tab” opens the workflow in a new tab of the browser.
- Download saves the latest version to a JSON file named after the key,
  such as `sales-review.json`.
- Delete deletes the workflow with every version. It shows only on the
  user’s own workflows.

If the backend keeps versions, a row expands to the workflow’s versions.
Each version has the same buttons, and downloads to a file named after
the key and the version, such as `sales-review_v6.json`. The open
version has no Load and no Delete, and the latest version has no Delete,
since a workflow always keeps its latest version.

The checkboxes select workflows, and the checkbox in the header selects
every workflow that matches the search. Download then saves the selected
workflows to one zip file, `workflows.zip`. If the user selected one
workflow, Download saves it to its JSON file instead. Delete deletes
those of the selected workflows that the user owns. Delete always asks
first, since a deleted workflow or version does not come back. If the
user deletes the open workflow, its board stays on the page, and Save
then asks for a key.

Upload adds workflows from JSON files that the user picks, each as a new
workflow, under the name of the board in the file. The backend makes
each workflow’s key from its file’s name, such as `sales-review-1` from
`sales-review (1).json`. So Upload never adds a version to a workflow
that exists already. Upload skips a file that the app cannot open, and a
notification names the file and says why.

### All versions

“All versions…” opens a dialog that lists every version of the open
workflow, the latest first. Its title names the workflow, as “All
versions of sales-review”. Each row holds the buttons of a version in
“All workflows”.

### The sharing settings

“Share…” opens the sharing settings of the open workflow, such as “Share
sales-review”. It shows only on the user’s own workflows, and only if
the backend can share them, as Connect can and a pins folder cannot.

The settings say who can open the workflow:

- Private: only the user.
- Restricted: the user, and the users and groups that the workflow is
  shared with.
- Logged-in: everyone who signs in.
- Public: everyone, without signing in.

Under Restricted, the settings list the users and groups that the
workflow is shared with. Each of them either can view the workflow, or
can also edit it, which lets them save new versions of it. The user
switches each between “Can view” and “Can edit”, and removes the share
with the button beside it. To share the workflow with someone new, the
user types the start of their name and picks them from the list, which
adds them as “Can view”. The members of a group may open the workflow,
those who join the group later included.

Under Logged-in and Public, everyone may open the workflow already. So
the settings list only the users and groups who can also edit it, under
“Who can also edit it”, and a user or group picked there can edit. If
the user picks Private, the plugin removes every share.

Each change applies at once, and the settings then show what the backend
holds.

## Drafts

While the user works on a board, the plugin keeps the unsaved work in
the browser’s own storage, as a draft. So the user does not lose the
work if the page, the browser or R crashes. By default, the plugin
writes the draft 5 seconds after a change. It also writes it when the
page’s tab is hidden, and before another board opens. Unsaved work is
what Undo can take back, so the plugin does not write a draft when the
user switches the dock’s view, for example.

The plugin writes drafts without the backend, so they work in every app,
also if the plugin has no backend. The save status says “Saved as draft”
each time the plugin writes the draft. It says “Autosave failed” if the
browser did not write the draft, and its tooltip then says why.

The drafts button counts the drafts that wait: those of pages that
closed or crashed, and those of boards that a page left for another
board. It never counts the draft that the page itself writes. Nor does
it count the drafts that the app’s other open tabs still write, unless
the app is served over plain HTTP. The button opens the dialog “Recover
drafts”, which lists the drafts, the latest first. Each row names the
draft’s workflow, or the board’s name if no workflow held the board, and
says how long ago the draft was written.

- Restore opens the draft’s board in place of the board on the page, and
  makes the draft’s workflow the open one. Save then adds a version to
  that workflow.
- Discard deletes the draft.

A draft goes once the user saves its board, or undoes every change since
the board opened or was last saved. It also goes once the user restores
or discards it, and, by default, 7 days after the plugin last wrote it.

### What the browser keeps

A draft stays in the browser that wrote it, on that device. Another
browser does not see it, and neither does the same browser on another
device. Two apps on one server keep their drafts apart.

A browser may also delete a draft before its time is up:

- A browser usually deletes the drafts of a private window once the user
  closes the private windows.
- A browser may delete what a site stores when the device runs short of
  space.
- Safari deletes what a site stores once the user has not used the site
  in the last seven days of browser use, if its cross-site tracking
  prevention is on.

If the browser’s storage for the site is full, the plugin cannot write a
draft, and the save status says “Autosave failed”.

## Without a backend

The plugin may have no backend in an app, as when the app’s deployment
lacks something that the backend needs ([Deploying the
plugin](#deploying-the-plugin)). A notification then says what is
missing. The workflows menu does not list any workflows, and Save is
greyed out, so the user cannot save. Drafts still keep the unsaved work
in the browser. The plugin tries the backend again when the next board
opens, as after “New workflow”.

A backend may also let the user open workflows but not save them. The
save status then says “Read-only”, and its tooltip says “You may open
workflows here but not save them.” Save and “Save as new workflow…” are
greyed out, and the dialogs leave out Upload and Delete. The user can
still open workflows and download them.

## Deploying the plugin

### The plugin in an app

If blockr.storage is installed, Record storage runs in every app by
default. Record storage then takes the place of core’s storage plugin.
That plugin’s Save downloads the board as a file, and its Open opens a
file that the user uploads.

A later release of blockr.core may change which plugins
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
runs by default. Then, if the board and the plugins of an app both lack
Record storage, the app saves boards as downloads, and nothing says so.
So an app script puts Record storage on its board. If the app’s plugins
then lack the class of Record storage,
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
stops with an error that names the class. The script also loads
blockr.storage, so that a deployment installs it with the app:

``` r

library(blockr.core)
library(blockr.storage)

serve(
  new_board(
    plugins = list(new_record_storage_plugin()),
    name = "Sales review"
  )
)
```

To keep core’s storage plugin, a script drops blockr.storage’s plugin
class from the table that
[`available_plugins()`](https://bristolmyerssquibb.github.io/blockr.core/reference/new_plugin.html)
gives, and passes the rest to
[`serve()`](https://bristolmyerssquibb.github.io/blockr.core/reference/serve.html)
in `plugins`:

``` r

serve(
  new_board(name = "Sales review"),
  plugins = subset(available_plugins(), package != "blockr.storage")
)
```

In the dock, the avatar sits among the other controls. A dock app moves
it after the options button by appending `navbar_storage("avatar")` to
its navbar, as in
`navbar = c(default_navbar(), navbar_storage("avatar"))`.

### The blockr options

The plugin reads five blockr options. A script sets each as an R option
`blockr.<name>`, and a deployment may set it as an environment variable
`BLOCKR_<NAME>` instead, such as `BLOCKR_PINS_BACKEND`.

| Blockr option | What it gives | Default |
|----|----|----|
| `storage_backend` | `"pins"`, for workflows that R keeps with pins, or the URL of a service of the deployment’s own | `"pins"` |
| `pins_backend` | Where R keeps the workflows: `"connect"`, for pins on Posit Connect under each visitor’s account, or a pins folder board | [`pins::board_local()`](https://pins.rstudio.com/reference/board_folder.html) off Connect, and none on Connect |
| `storage_tag` | The Connect tag of the workflows, by its name or by its path, as `Category/Name` | None |
| `storage_drafts` | When the plugin writes a draft after a change: `TRUE`, a number of seconds, or `FALSE` for no drafts | `TRUE`, which waits 5 seconds |
| `storage_draft_ttl` | How many days a draft lives after its last write | 7 |

R checks the first three as the app starts. If R would not use a value,
it stops the app with an error that names the option. So whoever deploys
the app learns which setting would do nothing. The plugin reads the last
two in the browser. If it does not take a value, it raises an error
notification that names the value, and does not write drafts.

### Posit Connect

On Connect, R keeps each visitor’s workflows as pins under the visitor’s
own account. R reaches Connect’s API with the visitor’s own key, so each
visitor reaches only what their account may reach. A deployment on
Connect takes these steps:

1.  The script, or the app’s settings on Connect, sets the blockr option
    `pins_backend` to `"connect"`. The script sets it with
    `options(blockr.pins_backend = "connect")`, and the settings set it
    as the environment variable `BLOCKR_PINS_BACKEND`. Without that
    option, R refuses to start on Connect. R also refuses `"connect"`
    off Connect, so a script that sets it runs only on Connect. If the
    app’s settings on Connect set it instead, the script still runs
    elsewhere, as on the deployer’s own computer.
2.  The app’s owner lets only users who sign in open the app.
3.  The app’s owner adds a Visitor API Key integration to the app, under
    Integrations in the app’s settings on Connect. Connect has provided
    such an integration by default since its release 2025.05.0.
4.  An administrator of Connect sets the integration’s maximum role to
    Publisher, and no higher.

R exchanges each visitor’s session for a key through that integration.
The key holds the lesser of the visitor’s role and the integration’s
maximum role. On Connect’s default roles, a visitor needs the Publisher
role to save, since a key with the Viewer role may not create content. A
visitor with the Viewer role can still open the workflows that others
share with them, and download them. Such a visitor sees Save, but
Connect refuses the save, and the dialog that asks for the workflow’s
key shows Connect’s answer. A maximum role of Publisher is enough for
everything that the plugin does. A higher one would put an
administrator’s rights in R’s process, which holds the visitor’s key.

If the app has no Visitor API Key integration, or a visitor has not
signed in, the plugin has no backend for that visitor ([Without a
backend](#without-a-backend)). A notification names what is missing, and
the visitor cannot save. Connect does not give a visitor’s key to an app
that anyone may open without signing in, so the app’s visitors cannot
save. Such an app sets `pins_backend` to a pins folder board instead, or
names a service of its own in `storage_backend`.

R needs Connect 2025.01.0 or later to exchange a visitor’s session for a
key, and Connect 2025.07.0 or later if the app has other integrations as
well.

Each workflow is a pin, a content item of its owner’s account on
Connect, named by the workflow’s key. So
[`pins::pin_download()`](https://pins.rstudio.com/reference/pin_download.html)
reads every workflow that the plugin saved. The pin’s title is the
board’s name, and Connect takes only titles of 3 to 1024 characters. So
a save on Connect fails for a board whose name is shorter or longer. The
sharing settings set who may open the pin. They also show a share that
someone added in Connect’s own settings.

The workflows menu and the dialog “All workflows” list every pin that
the visitor may open on Connect, including pins that another tool wrote.
The plugin cannot open such a pin, and a notification says so. Delete
deletes such a pin too, if the visitor owns it.

The blockr option `storage_tag` names a Connect tag, by its name or by
its path, as `Category/Name`. The workflows menu and the dialog “All
workflows” then list only the workflows that carry the tag, and R
applies the tag to each new workflow. The tag must exist on Connect, or
a first save fails. R cannot apply a category, a tag at the top of
Connect’s tree of tags. So if `storage_tag` names a category, R does not
apply a tag, and a new workflow does not show in the list. R refuses
`storage_tag` unless `pins_backend` is `"connect"`.

### A pins folder

A deployment that wants one store for every visitor sets `pins_backend`
to a pins folder board, such as one that
[`pins::board_folder()`](https://pins.rstudio.com/reference/board_folder.html)
makes:

``` r

options(blockr.pins_backend = pins::board_folder("/data/workflows"))
```

A pins folder board goes only into an R option, since an environment
variable holds a string. Every visitor of the app shares the folder,
which suits demos, examples and an easy setup. The account that R runs
under owns every workflow in the folder, so the plugin does not show the
avatar, and the workflows have no sharing settings. If `pins_backend` is
unset, R keeps the workflows in the folder of
[`pins::board_local()`](https://pins.rstudio.com/reference/board_folder.html).
On Connect, R then refuses to start.

On Connect, whoever deploys the app puts the folder on a disk that keeps
its files when the app is deployed again. Every R process of the app
needs to reach that disk. One such disk is a directory that an
administrator of Connect sets up for the app. A folder inside the app’s
own directory does not work, since Connect gives the app a new directory
each time the app is deployed.

### A service of the deployment’s own

A deployment can keep its workflows elsewhere, such as in a database,
behind a service of its own that speaks the storage API. The blockr
option `storage_backend` names the service by its URL:

``` r

options(blockr.storage_backend = "https://example.com/storage")
```

The browser then calls the service directly, not through R. R refuses to
start if `pins_backend` is set as well. The vignette [Write a storage
service](https://bristolmyerssquibb.github.io/blockr.storage/dev/articles/storage-service.md)
documents the storage API for whoever writes such a service.

### Saves through R

On Connect and in a pins folder, R serves the plugin’s calls in the
app’s own R process. That process also evaluates the board’s blocks, and
it does one thing at a time. So if the user saves while R evaluates
blocks, R saves once that evaluation ends. If an evaluation is due while
R saves, R starts it once the save ends. A save on Connect takes about a
second.

Shiny refuses an HTTP request larger than the R option
`shiny.maxRequestSize`, 5 MiB by default. So a board larger than that
saves through R only if the app raises that option, as
`options(shiny.maxRequestSize = 50 * 1024^2)` raises it to 50 MiB.
Otherwise such a save fails, and its message gives the status 413.

### Drafts

The plugin writes drafts in every app, 5 seconds after a change by
default. The blockr option `storage_drafts` changes that: a number gives
the seconds, and `0` has the plugin write after every change. The value
`FALSE` turns drafts off, and the controls then leave out the drafts
button. Without drafts, the user loses unsaved work when they open
another workflow or a version, pick “New workflow” or reload the page.
Nothing asks the user first. Several people may use an app in one
browser, as on a shared computer. Each of them would see the drafts of
the others, so such an app turns drafts off.

The blockr option `storage_draft_ttl` gives how many days a draft lives
after its last write. In Safari, a time longer than seven days holds
only for users who use the app again within seven days of browser use
([What the browser keeps](#what-the-browser-keeps)).

The plugin tells the drafts of different apps apart by the path of each
app’s URL. Users may reach an app at two paths, such as its content URL
on Connect and a vanity URL. The app then keeps a set of drafts for each
path. On a page served over HTTPS or from `localhost`, the plugin can
tell which drafts the app’s other open tabs still write. Over plain
HTTP, it cannot, so the drafts button counts those drafts too.

### The load lock

The blockr option `lock_load` puts an app under the load lock. Such an
app keeps the board that it opens with. The controls then leave out what
opens another board: the workflows menu, the version history of the Save
menu, and the drafts button. So the dialogs “All workflows”, “All
versions of” a workflow and “Recover drafts” do not open there, and the
plugin does not write drafts. Save, “Save as new workflow…”, Download
and “Share…” stay, and the save status still names the open workflow in
its tooltip.
