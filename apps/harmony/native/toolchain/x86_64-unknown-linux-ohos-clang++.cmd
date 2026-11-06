@echo off
rem x86_64 emulator target. Requires OHOS_NDK_HOME.
"%OHOS_NDK_HOME%\llvm\bin\clang++.exe" -target x86_64-linux-ohos --sysroot="%OHOS_NDK_HOME%\sysroot" -D__MUSL__ %*
