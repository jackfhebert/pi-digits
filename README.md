# Digits of pi

A web page that computes pi, and six other numbers, live and keeps going. The first digits stay huge at the top and shrink row by row, so they can be read and learned. Millions more stream into a field of tiny gray dots below. Type a number and every match lights up. Click a match to zoom in and read it.

All the computing happens on the device that has the page open. GitHub only compiles the program.

It runs until the device is out of memory, or reaches 32 million digits on a phone or tablet and 200 million on a computer.

## The numbers

| Button | Number | How it is computed |
| --- | --- | --- |
| π | 3.14159… | Chudnovsky series with binary splitting |
| e | 2.71828… | The sum of 1/k! with binary splitting |
| √2 | 1.41421… | One big square root |
| φ | 1.61803…, the golden ratio | (1 + √5) / 2 |
| 22/7 | 3.142857…, repeating | Written down directly |
| 101… | 0.101001000100001…, with growing gaps | Written down directly |
| 123… | 0.123456789101112…, the counting number | Written down directly |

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
| `engine/numbers.c` | Computes the numbers, using the GMP big-number library |
| `engine/build.sh` | Compiles it to WebAssembly |
| `site/worker.js` | Runs the engine in the background, in growing batches |
| `site/numbers.js` | The list of numbers and the text about matches |
| `site/layout.js` | Decides where each digit sits |
| `site/shaders.js` | Draws the digits and matches on the graphics chip |
| `site/search.js` | Finds matches |
| `site/app.js` | Streaming, camera, and controls |
| `test.js` | Checks the digits, search and layout |
| `.github/workflows/pages.yml` | Builds, tests and publishes on every push |

## How it works

- **Computing:** each batch doubles the number of digits. Pi and e reuse the terms already summed.
- **Layout:** the first few hundred digits have fixed rows at the top. The rest carry on below in rows of the same full width. When they reach the bottom of the screen, they get a little smaller and re-wrap.
- **Search:** a plain scan, about 5 million digits per frame. Typing another digit only re-checks the matches already found.

The rules behind how it looks are in [DESIGN.md](DESIGN.md).

## Does pi contain every number?

Probably, but nobody has proved it. It is proved that pi's digits go on forever without settling into a repeating cycle. In every test so far they also look random, and in an endless random string every pattern turns up again and again.

Never repeating is not enough by itself. The other numbers show why:

| Number | Repeats? | Contains every number? |
| --- | --- | --- |
| 22/7 | Yes | No |
| 0.101001… | No | No, it only uses 0 and 1 |
| Pi | No | Probably, but not proven |
| 0.123456… | No | Yes, it lists them all |

## Credits

Uses [GMP](https://gmplib.org), which is licensed under the LGPL v3 or GPL v2.
