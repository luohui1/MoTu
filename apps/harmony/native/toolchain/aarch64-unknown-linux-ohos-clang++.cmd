@echo off
rem Windows wrapper, same flags as the .sh wrapper in
rem https://doc.rust-lang.org/rustc/platform-support/openharmony.html
rem Requires OHOS_NDK_HOME = <DevEco SDK>\default\openharmony\native
"%OHOS_NDK_HOME%\llvm\bin\clang++.exe" -target aarch64-linux-ohos --sysroot="%OHOS_NDK_HOME%\sysroot" -D__MUSL__ %*
