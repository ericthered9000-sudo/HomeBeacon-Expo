fastlane documentation
----

# Installation

Make sure you have the latest version of the Xcode command line tools installed:

```sh
xcode-select --install
```

For _fastlane_ installation instructions, see [Installing _fastlane_](https://docs.fastlane.tools/#installing-fastlane)

# Available Actions

## Android

### android build

```sh
[bundle exec] fastlane android build
```

Build release AAB

### android upload_internal

```sh
[bundle exec] fastlane android upload_internal
```

Upload to internal testing track

### android upload_closed

```sh
[bundle exec] fastlane android upload_closed
```

Upload to closed testing track

### android deploy_internal

```sh
[bundle exec] fastlane android deploy_internal
```

Build and deploy to internal testing

### android deploy_closed

```sh
[bundle exec] fastlane android deploy_closed
```

Build and deploy to closed testing

----

This README.md is auto-generated and will be re-generated every time [_fastlane_](https://fastlane.tools) is run.

More information about _fastlane_ can be found on [fastlane.tools](https://fastlane.tools).

The documentation of _fastlane_ can be found on [docs.fastlane.tools](https://docs.fastlane.tools).
