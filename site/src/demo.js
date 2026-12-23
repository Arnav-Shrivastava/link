// Plays the hero illustration once. Without JavaScript, or with reduced motion, the page shows
// its last frame.
const demo = document.querySelector('.demo');
const typed = demo.querySelector('.typed');
const written = demo.querySelector('.written');
const replay = document.querySelector('#replay');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const text = { typed: typed.textContent, written: written.textContent };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let run = 0;

async function write(node, words, speed, mine) {
  for (let end = 1; end <= words.length && mine === run; end++) {
    node.textContent = words.slice(0, end);
    await wait(speed);
  }
}

async function play() {
  const mine = ++run;
  const step = (number) => {
    if (mine === run) demo.dataset.step = number;
  };
  typed.textContent = '';
  written.textContent = '';
  step(0);
  await wait(500);
  await write(typed, text.typed, 38, mine);
  await wait(350);
  step(1);
  await wait(450);
  await write(written, text.written, 22, mine);
  await wait(300);
  step(2);
  await wait(750);
  step(3);
  await wait(350);
  step(4);
}

replay.hidden = calm.matches;
replay.addEventListener('click', () => void play());
if (!calm.matches) void play();
