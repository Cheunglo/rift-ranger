import { trainingMoves } from './boss-attacks.mjs?v=96';

const queueLimit = 3;

/** Own the editable move queue and pass an independent snapshot to the round. */
export function createTrainingControls(onRun) {
  const panel = document.getElementById('training-controls');
  const arena = document.getElementById('arena');
  const touchControls = document.getElementById('mobile-controls');
  const move = document.getElementById('training-move');
  const add = document.getElementById('training-add-move');
  const run = document.getElementById('training-run-queue');
  const list = document.getElementById('training-queue');
  const status = document.getElementById('training-queue-status');
  const names = new Map(trainingMoves.map(({ id, name }) => [id, name]));
  const queue = [];
  let running = false;
  let compact = false;

  for (const [slot, label] of [['regular', 'Regular'], ['special', 'Special'], ['status', 'Status']]) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const entry of trainingMoves) {
      if (entry.slot === slot) group.append(new Option(entry.name, entry.id));
    }
    move.append(group);
  }

  /** Disable queue edits during playback and reflect the queue limit. */
  function updateButtons() {
    move.disabled = add.disabled = running || queue.length >= queueLimit;
    run.disabled = running || queue.length === 0;
    for (const button of list.querySelectorAll('button')) button.disabled = running;
    status.textContent = running ? (compact ? 'Running…' : 'Running queue…') :
      queue.length + ' / ' + queueLimit + (compact ? '' : ' moves');
  }

  /** Rebuild the ordered list with a remove control for each queued move. */
  function renderQueue() {
    list.replaceChildren(...queue.map((id, index) => {
      const name = names.get(id);
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary';
      const title = document.createElement('span');
      title.textContent = (index + 1) + '. ' + name;
      const symbol = document.createElement('span');
      symbol.textContent = '×';
      symbol.setAttribute('aria-hidden', 'true');
      remove.title = name;
      remove.append(title, ' ', symbol);
      remove.setAttribute('aria-label', 'Remove move ' + (index + 1) + ', ' + name);
      remove.addEventListener('click', () => {
        queue.splice(index, 1);
        renderQueue();
        add.focus({ preventScroll: true });
      });
      item.append(remove);
      return item;
    }));
    updateButtons();
  }

  add.addEventListener('click', () => {
    if (running || queue.length >= queueLimit) return;
    queue.push(move.value);
    renderQueue();
    if (queue.length === queueLimit) run.focus({ preventScroll: true });
  });
  run.addEventListener('click', () => {
    if (!running && queue.length) onRun([...queue]);
  });
  renderQueue();

  return {
    /** Place the compact keyboard row above the arena or restore the touch layout. */
    show(visible, keyboard = false) {
      compact = visible && keyboard;
      panel.hidden = !visible;
      panel.toggleAttribute('data-compact', compact);
      if (compact) arena.before(panel);
      else touchControls.after(panel);
      add.textContent = compact ? 'Add' : 'Add move';
      run.textContent = compact ? 'Start' : 'Run queue';
      running = false;
      updateButtons();
      if (compact) panel.scrollIntoView({ block: 'start' });
    },
    /** Refresh controls only when playback starts or ends. */
    setRunning(active) {
      if (active === running) return;
      running = active;
      updateButtons();
    },
  };
}
