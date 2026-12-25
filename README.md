# Digits of pi

A web page that computes pi live and keeps going. It starts on 3.14159 and pulls back as digits stream in, until millions of them are tiny gray dots. Type a number and every match lights up. Click a match to zoom in and read it.

All the computing happens on the device that has the page open. GitHub only compiles the program.

It runs until the device is out of memory, or reaches 32 million digits on a phone or tablet and 200 million on a computer.

## Run it yourself

On Ubuntu 24.04, turn on source packages (`deb-src`) in apt, then:

    sudo apt-get install emscripten dpkg-dev xz-utils
    engine/build.sh
    node test.js
    python3 -m http.server --directory site

Then open http://localhost:8000.

## Files

| File | What it does |
| --- | --- |
| `engine/pi.c` | Computes pi, using the GMP big-number library |
| `engine/build.sh` | Compiles it to WebAssembly |
| `site/worker.js` | Runs the engine in the background, in growing batches |
| `site/layout.js` | Decides where each digit sits |
| `site/shaders.js` | Draws the digits and matches on the graphics chip |
| `site/search.js` | Finds matches |
| `site/app.js` | Streaming, camera, and controls |
| `test.js` | Checks the digits, search and layout |
| `.github/workflows/pages.yml` | Builds, tests and publishes on every push |

## How it works

- **Computing:** the Chudnovsky series with binary splitting. Each batch doubles the number of digits and reuses the terms already summed.
- **Layout:** after the first thousand or so, each digit has a permanent spot. New ones go into strips on the right or the bottom, so matches stay still as the view pulls back.
- **Search:** a plain scan, about 5 million digits per frame. Typing another digit only re-checks the matches already found.

## Does pi contain every number?

Probably, but nobody has proved it. It is proved that pi's digits go on forever without settling into a repeating cycle. In every test so far they also look random, and in an endless random string every pattern turns up again and again.

## Credits

Uses [GMP](https://gmplib.org), which is licensed under the LGPL v3 or GPL v2.
