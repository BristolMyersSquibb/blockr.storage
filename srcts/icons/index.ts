// The icons of Lucide that Record storage draws, from @blockr/ui/icons
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.7.3#the-icons),
// and the one place in the package's code that imports them.
// The dialog of records and the sharing settings draw each with blockr.ui's
// Icon.
// The build bundles what this file exports, minified, into the package's
// vendor file, vendor-<hash>.js, and leaves each import of this file an import
// of the vendor file (../build/build.ts).
// So the package's own files hold none of the icons, as the vendor check asks,
// and the vendor file holds these icons alone, of the 2,100 or so that the
// entry offers.
//
// - ChevronRight on the button that shows a record's versions, and
//   ChevronDown on the button that hides them.
// - SquareArrowUpRightExit on the link that opens a record in a new tab, as
//   core draws it on the button that opens a board action in full.
// - Download on Download, Trash on Delete, as core draws it on the board
//   action that removes a block, and Upload on Upload.
// - User before the name of a user, and Users before the name of a group, in
//   the shares and in the search of the sharing settings.
// An icon that the package starts to draw goes here.

export { ChevronDown, ChevronRight, Download, SquareArrowUpRightExit, Trash, Upload, User, Users } from "@blockr/ui/icons";
