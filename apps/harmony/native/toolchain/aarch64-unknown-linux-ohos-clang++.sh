#!/bin/sh
# Same as https://doc.rust-lang.org/rustc/platform-support/openharmony.html
# Requires OHOS_NDK_HOME = <ohos-sdk>/linux/native
exec "$OHOS_NDK_HOME/llvm/bin/clang++" \
  -target aarch64-linux-ohos \
  --sysroot="$OHOS_NDK_HOME/sysroot" \
  -D__MUSL__ \
  "$@"
