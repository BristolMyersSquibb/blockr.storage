// The icons of Lucide that Record storage draws, from @blockr/ui/icons
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.7.3#the-icons),
// and the one place in the package's code that imports them.
// The package draws each with blockr.ui's Icon.
// The build bundles what this file exports, minified, into the package's
// vendor file, vendor-<hash>.js, and leaves each import of this file an import
// of the vendor file (../build/build.ts).
// So the package's own files hold none of the icons, as the vendor check asks,
// and the vendor file holds these icons alone, of the 2,100 or so that the
// entry offers.
//
// - User before the name of a user, and Users before the name of a group, in
//   the shares and in the search of the sharing settings.
// An icon that the package starts to draw goes here.

export { User, Users } from "@blockr/ui/icons";
