These are high-level instructions for building the app.

# Basic build

1. Run `yarn` to install the latest version of the deps.
2. From the `ios` directory run `pod install`
3. Build from xcode

Or run `scripts/mac-build.sh`, which does all of it (and the checks) for the simulator, unsigned, and writes a log to send back when it fails. Its header lists the options.

# Update deploy version (and include a new bundle)

Before doing the above build do the following:

1. Update the export url (your own host, set as `PUBLIC_URL` and the `SSH_*` variables for `deploy_dist.sh`; `https://expo.example.com` is a placeholder) and the deploy version (the number in it) in:
  1. ios/ciphwren/Supporting/EXShell.{plist,json}
  2. `deploy_dist.sh`
2. run `yarn export` the same way it's run in `deploy_dist.sh` (you can essentially run the script and just let the deployment itself fail).
3. Copy over the bundle and the manifest to the right place:
  1. `cp dist/bundles/ios-*.js ios/ciphwren/Supporting/shell-app.bundle`
  2. `cp dist/ios-index.json ios/ciphwren/Supporting/shell-app-manifest.json`
4. Follow the basic build instructions above.
