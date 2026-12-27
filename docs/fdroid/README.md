# Submitting Gereh to F-Droid

`app.gereh.puzzle.yml` in this directory is a draft of the F-Droid build
metadata for Gereh (`app.gereh.puzzle`). It is kept in this repository so it
can be reviewed alongside the app; nothing in this repo reads it. Submission
means copying it into a fork of
[fdroiddata](https://gitlab.com/fdroid/fdroiddata) as
`metadata/app.gereh.puzzle.yml` and opening a merge request there.

F-Droid builds the app itself from the tagged source commit, on a machine
with none of our keys, and signs the APK with its own key. The recipe
therefore has to reproduce the whole CI build from a clean checkout:
install Node 22 and the icon tools, `npm ci`, build the web bundle, generate
the Capacitor Android project, patch it, sync, generate icons, and let
Gradle assemble the release APK.

## The F-Droid build variant

The recipe builds with `GEREH_FDROID=1` for both the web build and
`scripts/patch-android-updater.mjs`. That variant:

- hides the in-app updater UI, and resolves the updater JavaScript
  modules (`release-update`, `update-policy`, `download-progress` and the
  native-plugin bridge) to inert stubs in `src/core/fdroid-stubs/` and
  `src/fdroid-stubs/`, so no release-check/download code or update URL is
  present in the bundle at all («چه‌خبر؟» lives in `src/core/whats-new.js`
  and is not stubbed);
- omits the native updater code, its permissions and its WorkManager job;
- removes the `INTERNET` permission;
- writes `versionName`/`versionCode` into the generated
  `android/app/build.gradle` (2.8.1 / 2080199 for the first submission;
  the version code formula adds a suffix of 99 for stable releases).

This matters for policy: an app distributed by F-Droid must not update
itself outside F-Droid, and with no network permission, no ads and no
tracking there should be **no anti-features** to declare for this build
(no `Ads`, `Tracking`, `NonFreeDep`, `NonFreeNet`, `UpstreamNonFree`, …).
If a reviewer asks about the updater in the GitHub build, the answer is
that its modules are compiled out of the F-Droid variant (stubbed at
resolve time in `vite.config.js`), not merely disabled at runtime: the
bundle contains no update URL and registers no updater plugin. Be ready
to point at the `GEREH_FDROID` switch and the stub modules in the tagged
source.

## Before submitting

1. **Tag the release.** The recipe builds version 2.8.1, so the `v2.8.1`
   tag must exist on GitHub and point at the exact commit to be built,
   with `version` in `package.json` already at 2.8.1.
2. **Fill in the commit placeholder.** The recipe intentionally contains
   `commit: REPLACE_WITH_V2.8.1_TAG_COMMIT`. Replace it with the full
   40-character hash the tag points at:

   ```sh
   git rev-parse v2.8.1^{}
   ```

   Use the hash, not the tag name. **Until this is done the file is not
   valid fdroiddata metadata**: strict lint will reject the placeholder
   (it is not a commit), and `fdroid build` cannot check anything out.
   That is deliberate — the file in this repo must not pretend to pin a
   commit that does not exist yet — but do not open the merge request
   with the placeholder still in it.
3. **Check the store listing metadata.** F-Droid reads the listing from
   the app's own source repo, in fastlane layout:
   `fastlane/metadata/android/<locale>/` with `title.txt`,
   `short_description.txt`, `full_description.txt`, `images/icon.png`,
   `images/phoneScreenshots/…` and
   `changelogs/2080199.txt` (named by version code). This must be present
   in the tagged tree; if a locale or the changelog is missing, add it
   before tagging rather than after. Do not put `Name`/`Summary`/
   `Description` in the yml instead — those fields override the in-repo
   metadata and reviewers will ask for them to be removed.
4. **Confirm the version code matches.** The APK produced by the recipe
   must report `versionCode 2080199` / `versionName 2.8.1`, exactly as in
   the `Builds` entry and `CurrentVersionCode`. F-Droid checks the built
   APK against the metadata and fails the build on a mismatch.

## Submission steps

1. Create a GitLab account if needed and fork
   <https://gitlab.com/fdroid/fdroiddata>. Work on a branch named after
   the app, e.g. `app.gereh.puzzle`, not on a protected branch.
2. Copy the recipe into the fork and fill in the commit hash:

   ```sh
   cp docs/fdroid/app.gereh.puzzle.yml \
     ~/fdroiddata/metadata/app.gereh.puzzle.yml
   ```

3. Validate and test-build it in the official buildserver container
   (this is the environment F-Droid itself builds in; a build that only
   works on a developer machine proves little):

   ```sh
   git clone --depth=1 https://gitlab.com/fdroid/fdroidserver ~/fdroidserver
   docker run --pull=always --rm -itu vagrant --entrypoint /bin/bash \
     -v ~/fdroiddata:/build:z \
     -v ~/fdroidserver:/home/vagrant/fdroidserver:Z \
     registry.gitlab.com/fdroid/fdroidserver:buildserver
   ```

   Inside the container:

   ```sh
   . /etc/profile
   export serverwebroot=/build
   cd /build
   fdroid readmeta
   fdroid rewritemeta app.gereh.puzzle
   fdroid lint app.gereh.puzzle
   fdroid checkupdates --allow-dirty app.gereh.puzzle
   fdroid build app.gereh.puzzle
   ```

   `rewritemeta` rewrites the file into canonical fdroiddata form (field
   order, wrapping, and it strips comments — which is why the recipe has
   none). Commit whatever it produces, even if it differs from the copy
   in this repo, and then sync the result back here. `lint` should be
   silent. `build` is the real test and takes a while; it needs network
   access for `npm ci`, the Node tarball and Gradle dependencies, exactly
   as the F-Droid buildserver has.
4. Commit only `metadata/app.gereh.puzzle.yml`, push the branch to the
   fork, and open a merge request against fdroiddata `master` titled
   exactly:

   ```
   New App: app.gereh.puzzle
   ```

   Fill in the MR template. In the description, briefly state: MIT
   licence, no anti-features, the `GEREH_FDROID=1` variant removes the
   self-updater and the `INTERNET` permission, the Android project is
   generated by Capacitor during `prebuild` (it is not committed), and
   Node is pinned by version and SHA-256 because the project requires
   Node `>=22 <23`.
5. Expect review rounds. Packagers typically check the licence of the
   app and its dependencies, look for non-free binaries or trackers in
   the built APK, question every `sudo` command and every
   `scanignore`/`scandelete`, and may push fixup commits to the MR
   branch themselves. Answer in the MR, push changes to the same branch,
   and keep this repo's copy in sync with whatever finally merges.
   After merging, the first build still has to run on the buildserver
   and be published to the index, so the app does not appear instantly.

## Known risks to verify in the test build

These are the parts of the recipe most likely to need adjustment; the
container build above is where they will show up.

- **`subdir` does not exist in the checkout.** `android/` is generated by
  `npx cap add android` during `prebuild`, but fdroidserver runs
  `init`/`prebuild` with the working directory set to `subdir`
  (`android/app`) — hence the leading `cd ../..`. If the buildserver
  refuses to enter a non-existent `subdir` before `prebuild` runs, the
  recipe cannot work as written and one of these is needed instead:
  commit the generated `android/` project (or at least the part
  fdroidserver needs) to this repo, or restructure the recipe to build
  from the repo root with an explicit `build:`/`output:`. Settle this
  with the packagers rather than guessing; it is the first thing the
  test build proves or disproves.
- **Automatic update checking may not work.** The recipe sets
  `UpdateCheckMode: Tags` with `AutoUpdateMode: Version` (no pattern —
  that is the correct pairing for `Tags`). By default, `Tags` mode reads
  the version from `AndroidManifest.xml`/`build.gradle` in each tagged
  tree, but neither is committed here, so `fdroid checkupdates` may find
  nothing. Test it in the container. If it fails, options are: commit a
  small version file (for example a `.versioncode` file, or rely on
  `package.json` for the name) and add an `UpdateCheckData` line that
  extracts version name and code from committed files; or fall back to
  manual updates (`UpdateCheckMode: Static`, `AutoUpdateMode: None`)
  and open a small fdroiddata MR per release. Do not claim auto-updates
  work until `checkupdates` has been seen to find 2.8.1.
- **Downloading Node in `sudo`.** The recipe downloads the official
  Node v22.23.1 linux-x64 tarball and verifies it against a pinned
  SHA-256 before extracting to `/usr/local`. Reviewers may ask why the
  Debian `nodejs` package is not used; the answer is the project's
  `engines: >=22 <23` constraint. If the buildserver's Debian release
  ships a suitable Node by submission time, prefer the package and drop
  the download. The `apt-get` line also installs `curl` (for the
  download) and `python3-pil`/`python3-cairosvg` (for
  `scripts/generate-android-icons.py`).
- **Binary scanning.** `scandelete: node_modules` tells the scanner to
  delete binary files under `node_modules` (native addons, the Capacitor
  template archive, …) instead of failing the build; the JavaScript and
  Android library sources Gradle needs stay in place. The generated
  tree may still trip the scanner elsewhere — the Gradle wrapper jar,
  font files copied into `assets/public`, splash/icon PNGs. Only add
  `scanignore`/`scandelete` entries for specific paths, with a reason
  ready for the MR; blanket ignores will be rejected.

## Reproducible builds: honest assessment

Do not claim reproducible builds yet. The recipe does not set `Binaries:`
or `AllowedAPKSigningKeys:`, so F-Droid will sign with its own key and
publish its own build. That also means users cannot switch between the
GitHub APK and the F-Droid APK in place: different signing keys make
Android refuse the update, so switching requires uninstall/reinstall
(and losing local data). Say so in release notes once the app is listed.

What is already in our favour:

- npm dependencies are pinned by `package-lock.json` and installed with
  `npm ci`, and the Capacitor Android template comes from that pinned
  dependency tree, so the generated `android/` project is determined by
  the lockfile rather than by whatever is current on build day.
- Node itself is pinned by version and checksum.
- Icons are generated from committed sources by a committed script.

What can still differ between two builds of the same commit:

- the JDK, Gradle and Android Gradle Plugin versions on the buildserver
  versus CI (fdroidserver substitutes its own Gradle for the wrapper);
- `python3-pil`/`python3-cairosvg` versions, which can change PNG
  encoding, metadata chunks and rasterisation of the icons;
- Vite bundle output if absolute paths, timestamps or environment leak
  into it (sourcemaps are the usual suspect);
- zip entry ordering and timestamps in the APK, and any build-id or
  baseline-profile generation;
- the signing key itself, which differs by design unless upstream
  verification is set up.

To check, build the F-Droid variant locally from the tagged commit
(`GEREH_FDROID=1` throughout — comparing against the normal GitHub
release APK is meaningless, since the updater and permissions differ),
take the unsigned APK from the container build, and diff them:

```sh
diffoscope fdroid-unsigned.apk local-unsigned.apk
```

Look first at `AndroidManifest.xml` (permissions, version), the
`assets/public` bundle hashes, `res/` icons, and the dex files; ignore
the signature block. Only if the two match byte-for-byte apart from
signing is it worth adding `Binaries:`/`AllowedAPKSigningKeys:` and
asking F-Droid to publish the upstream-signed APK after verification.
Until that has actually been demonstrated, treat reproducibility as a
goal, not a property.

## After inclusion

- Each new release: tag `vX.Y.Z` on GitHub, update the fastlane
  changelog for the new version code, and either let the auto-update
  check open the fdroiddata change (if `checkupdates` works — see
  above) or open a small MR adding a new `Builds` entry with the new
  commit hash and bumping `CurrentVersion`/`CurrentVersionCode`.
- Keep the copy of the recipe in this directory identical to the merged
  fdroiddata file, so the next version bump starts from the truth.
- If the build recipe has to change for a new version (new Node major,
  new system packages), say so in that version's MR; packagers re-review
  `sudo` changes.

## References

- Build Metadata Reference:
  <https://f-droid.org/docs/Build_Metadata_Reference/>
- Submitting to F-Droid Quick Start Guide:
  <https://f-droid.org/docs/Submitting_to_F-Droid_Quick_Start_Guide/>
- fdroiddata contributing guide:
  <https://gitlab.com/fdroid/fdroiddata/-/blob/master/CONTRIBUTING.md>
