// Plays four example tasks once each, then stops. With reduced motion every task shows its
// last frame. Steps come from the page: data-point is the target of a step, data-write is typed
// during it, data-at appears after it, and data-until disappears after it.
const demo = document.querySelector('.demo');
const stage = demo.querySelector('.stage');
const pointer = demo.querySelector('.pointer');
const note = demo.querySelector('.note');
const control = document.querySelector('#replay');
const tabs = [...demo.querySelectorAll('[data-show]')];
const scenes = tabs.map((tab) => demo.querySelector(`[data-scene='${tab.dataset.show}']`));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const words = new Map(
  [...demo.querySelectorAll('.typed, .card b, .card span, .status, [data-write]')].map((node) => [
    node,
    node.textContent,
  ]),
);
let run = 0;
let last = 0;

const show = (node, on) => node.classList.toggle('off', !on);

async function write(node, speed, mine) {
  const text = words.get(node);
  for (let end = 1; end <= text.length && mine === run; end++) {
    node.textContent = text.slice(0, end);
    await pause(speed);
  }
}

/** Shows what is on screen once `step` steps are finished. */
function draw(scene, step) {
  scene.querySelectorAll('.steps li').forEach((item, index) => show(item, index < step));
  scene.querySelectorAll('[data-at], [data-write], [data-until]').forEach((node) => {
    const { at, write: typed, until } = node.dataset;
    show(node, step >= Number(at ?? typed ?? 0) && !(until && step >= Number(until)));
  });
}

function point(scene, step, risky) {
  demo.querySelectorAll('.mark').forEach((node) => node.classList.remove('mark', 'risky'));
  const targets = [...scene.querySelectorAll('[data-point]')];
  const target = targets.find((node) => node.dataset.point.split(' ').includes(String(step)));
  pointer.classList.toggle('on', Boolean(target));
  if (!target) return;
  target.classList.add('mark');
  target.classList.toggle('risky', risky);
  const box = target.getBoundingClientRect();
  const frame = stage.getBoundingClientRect();
  pointer.style.setProperty('--x', `${box.left - frame.left + Math.min(box.width * 0.7, 150)}px`);
  pointer.style.setProperty('--y', `${box.top - frame.top + box.height * 0.6}px`);
}

function select(index) {
  last = index;
  scenes.forEach((scene, at) => scene.classList.toggle('show', at === index));
  tabs.forEach((tab, at) => tab.setAttribute('aria-pressed', String(at === index)));
  note.textContent = scenes[index].dataset.note;
}

function finish(scene) {
  const steps = scene.querySelectorAll('.steps li').length;
  const risky = scene.dataset.scene === 'mail';
  for (const [node, text] of words) if (scene.contains(node)) node.textContent = text;
  draw(scene, steps);
  const card = scene.querySelector('.card');
  card.classList.toggle('risky', risky);
  show(card, true);
  show(card.querySelector('.buttons'), scene.dataset.scene !== 'sheet');
  const status = scene.querySelector('.status');
  status.classList.toggle('good', ['sheet', 'settings'].includes(scene.dataset.scene));
  show(status, true);
  point(scene, steps + 1, risky);
}

async function play(index, mine) {
  const scene = scenes[index];
  const [card, status, ask] = ['.card', '.status', '.ask'].map((name) => scene.querySelector(name));
  const [title, detail] = card.querySelectorAll('b, span');
  const guide = scene.dataset.scene === 'settings';
  const steps = [...scene.querySelectorAll('.steps li')];

  select(index);
  draw(scene, 0);
  show(card, false);
  show(status, false);
  card.classList.remove('risky');
  point(scene, 0, false);
  scene.querySelector('.typed').textContent = '';
  await pause(450);
  if (mine !== run) return;
  ask.classList.toggle('hearing', scene.dataset.scene === 'calendar');
  await write(scene.querySelector('.typed'), 30, mine);
  ask.classList.remove('hearing');
  await pause(450);

  for (const [at, item] of steps.entries()) {
    if (mine !== run) return;
    title.textContent = item.textContent;
    detail.textContent = guide ? words.get(detail) : 'You approve every action.';
    status.textContent = guide ? 'Your turn' : 'Needs approval';
    show(card.querySelector('.buttons'), true);
    status.classList.toggle('good', guide);
    show(status, true);
    show(card, true);
    point(scene, at + 1, false);
    await pause(1100);
    card.classList.add('press');
    await pause(180);
    card.classList.remove('press');
    if (mine !== run) return;
    show(card, false);
    draw(scene, at + 1);
    const typing = scene.querySelector(`[data-write='${at + 1}']`);
    if (typing) await write(typing, 16, mine);
    await pause(350);
  }
  if (mine === run) finish(scene);
}

async function playFrom(first) {
  const mine = ++run;
  control.textContent = 'Pause';
  for (let index = first; index < scenes.length; index++) {
    await play(index, mine);
    if (mine === run) await pause(3200);
    if (mine !== run) return;
  }
  control.textContent = 'Replay';
}

/** Stops on the finished picture of one task. */
function rest(index) {
  run++;
  select(index);
  finish(scenes[index]);
  control.textContent = 'Replay';
}

document.documentElement.classList.add('js');
demo.querySelector('.tabs').hidden = false;
control.hidden = calm;
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => (calm ? rest(index) : void playFrom(index)));
});
control.addEventListener('click', () => {
  if (control.textContent === 'Pause') rest(last);
  else void playFrom(last === scenes.length - 1 ? 0 : last);
});
rest(0);
if (!calm) {
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      if (run === 1) void playFrom(0);
    },
    { threshold: 0.35 },
  );
  seen.observe(stage);
}
