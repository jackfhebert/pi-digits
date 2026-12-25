#!/bin/bash
# Builds site/engine.js and site/engine.wasm.
# Needs Ubuntu 24.04 with: sudo apt-get install emscripten dpkg-dev xz-utils
set -euo pipefail
cd "$(dirname "$0")"
GMP_VERSION=6.3.0
mkdir -p build
cd build

if [ ! -f gmp/.libs/libgmp.a ]; then
  # GMP's source, from Ubuntu's archive. apt checks its signature.
  apt-get source --download-only gmp
  rm -rf gmp
  mkdir gmp
  tar -xf gmp_${GMP_VERSION}+dfsg.orig.tar.xz -C gmp --strip-components=1
  cd gmp
  # Ubuntu's copy has the manual removed, but configure still expects the folder.
  mkdir -p doc
  printf 'all:\n' > doc/Makefile.in
  CC_FOR_BUILD=gcc emconfigure ./configure --host=none --disable-assembly \
    --disable-shared --enable-static CFLAGS="-O3" > configure.log
  emmake make -j"$(nproc)" > make.log
  cd ..
fi

emcc -O3 ../numbers.c gmp/.libs/libgmp.a -Igmp -o ../../site/engine.js \
  -s ALLOW_MEMORY_GROWTH=1 -s MAXIMUM_MEMORY=4GB -s INITIAL_MEMORY=16MB \
  -s MODULARIZE=1 -s EXPORT_NAME=NumberEngine -s ENVIRONMENT=web,worker,node \
  -s EXPORTED_FUNCTIONS=_number_digits -s EXPORTED_RUNTIME_METHODS=HEAPU8
ls -l ../../site/engine.js ../../site/engine.wasm
