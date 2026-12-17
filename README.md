# Jams From Nowhere

**An explorable explanation of phantom traffic jams:** why traffic stops when nothing is in the way.

▶ **Play it:** https://phantom-jams.vercel.app

![Jams From Nowhere: a ring road of cars, some stuck in a jam](thumbnail.png)

You get 22 cars on a circular track, the same setup as a real 2008 experiment in Japan. You can:

1. **Tap one car's brakes** and watch a jam appear and never go away.
2. **Watch the jam drive backwards** on a live space–time chart while every car drives forwards.
3. **Drive the front car** of a line of ten and see your short stop travel to the back of the line.
4. **Find the tipping point**: change the number of cars, the gap drivers keep and how much they wobble,
   then run an experiment that draws traffic's "fundamental diagram" (flow against density).
5. **Be one of the drivers** and try to dissolve a jam by driving smarter, not faster.
6. **Add calm, self-driving-style cars** and see how few it takes to make the jam go away.

Everything runs live in the browser. There is nothing to install and no login.

## Built with

- Plain **HTML, CSS and JavaScript** (ES modules). No framework, no build step.
- **Canvas 2D** for all the drawings.
- The **Intelligent Driver Model** (Treiber, Hennecke & Helbing, 2000) for how each car drives.
- Fonts: [Tilt Warp](https://fonts.google.com/specimen/Tilt+Warp) and
  [Instrument Sans](https://fonts.google.com/specimen/Instrument+Sans) from Google Fonts (SIL Open Font License).
  The colours and button style are a tribute to the [Hack Club Explorables](https://explorables.hackclub.com/) site.

## Run it locally

ES modules don't load from `file://`, so serve the folder with any static server:

```sh
python -m http.server 8000
# then open http://localhost:8000
```

Run the model's tests (Node 20+):

```sh
node --test
```

The tests check that the simulation really does what the page says: one brake tap causes a jam,
fewer cars or a 2-second gap prevent it, one calm car clears it, and cars never overlap.

## How the code is organised

| File | What it does |
|------|--------------|
| `js/sim.js` | The physics. A `Road` holds cars on a ring or a straight road and moves them with the Intelligent Driver Model. No drawing, so it can be tested in Node. |
| `js/views.js` | Drawing: the ring road, the straight road, the space–time chart, the speed chart and the flow chart. |
| `js/main.js` | Connects each section of the page to its simulation, sliders and buttons. Only widgets on screen are simulated. |
| `css/style.css` | All the styling, including the phone layouts. |
| `tests/sim.test.mjs` | Tests for the model. |

### The model in one line

Each driver's acceleration is

```
a · [ 1 − (v / v₀)⁴ − (s* / s)² ]     where  s* = s₀ + v·T + v·Δv / (2·√(a·b))
```

- `v` is the driver's speed and `v₀` is the speed they'd like.
- `s` is the gap to the car ahead, and `s*` is the gap they want.
- `T` is the time gap (1 s by default).
- `Δv` is how much faster they are than the car ahead.
- A small random "wobble" makes them human.

"Calm" cars use a bigger gap and aim for their own recent average speed instead of chasing the car ahead.
This is a simplified version of the controller used in the 2016 Arizona field experiment.

## Sources

- Sugiyama et al. (2008), *Traffic jams without bottlenecks: experimental evidence for the physical mechanism of the formation of a jam*, New Journal of Physics 10, 033001.
- Treiber, Hennecke & Helbing (2000), *Congested traffic states in empirical observations and microscopic simulations*, Physical Review E 62, 1805.
- Stern et al. (2018), *Dissipation of stop-and-go waves via control of autonomous vehicles: field experiments*, Transportation Research Part C 89.

## Credits

Code written with help from an AI assistant (Claude). All drawings are made in code; the project uses no images, art or audio.

## License

[MIT](LICENSE)
