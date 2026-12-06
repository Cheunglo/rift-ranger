import { trainingMoves } from './boss-attacks.mjs?v=97';
import { bossBodies } from './boss-bodies.mjs?v=82';
import { bossProfiles } from './boss-profiles.mjs?v=64';
import { parseFightId, rollFight } from './boss-fights.mjs?v=98';

const options = document.getElementById('fight-options');
const bodyChoice = document.getElementById('boss-choice');
const idInput = document.getElementById('fight-id-input');
const inputMessage = document.getElementById('fight-id-error');
const stats = document.getElementById('boss-profile');
const sharePanel = document.getElementById('fight-share');
const currentId = document.getElementById('current-fight-id');
const currentMoves = document.querySelectorAll('#fight-moveset [data-slot]');
const moveNames = new Map(trainingMoves.map(({ id, name }) => [id, name]));
const shareMessage = document.getElementById('fight-share-message');

const randomOption = bodyChoice.firstElementChild;
for (const [code, body] of Object.entries(bossBodies)) {
  bodyChoice.add(new Option(body.label ?? body.name, code), randomOption);
}
bodyChoice.value = 'R';

const linkedId = new URLSearchParams(location.search).get('boss');
if (linkedId) {
  options.open = true;
  idInput.value = linkedId;
}

/** Show stats for the typed fight ID or the current body choice. */
function showProfile() {
  const profile = idInput.value.trim() ? parseFightId(idInput.value)?.profile : bossProfiles[bodyChoice.value];
  stats.textContent = profile?.summary ?? (bodyChoice.value === 'random' && !idInput.value.trim() ?
    'Roll a boss with one Regular, one Special, and one Status move.' : '');
}

showProfile();
idInput.addEventListener('input', () => {
  clearValidation();
  showProfile();
});
bodyChoice.addEventListener('change', () => {
  idInput.value = '';
  clearValidation();
  showProfile();
});

/** Clear the inline fight ID error and its accessible invalid state. */
function clearValidation() {
  idInput.removeAttribute('aria-invalid');
  inputMessage.textContent = '';
}

/** Expose the boss picker only in sessions that use fight IDs. */
export function showFightOptions(visible) {
  options.hidden = !visible;
}

/** Resolve a typed fight ID or roll a fight for the selected boss. */
export function chooseFight() {
  if (!idInput.value.trim()) return rollFight(bodyChoice.value);
  const fight = parseFightId(idInput.value);
  if (fight) {
    clearValidation();
    return fight;
  }
  options.open = true;
  idInput.setAttribute('aria-invalid', 'true');
  inputMessage.textContent = 'Enter a valid fight ID, such as RR1-T-AMP-SPL.';
  idInput.focus();
  return null;
}

/** Show the shareable ID and names from the same fight configuration. */
export function showFightId(fight) {
  currentId.value = fight?.id ?? '';
  for (const entry of currentMoves) {
    entry.textContent = moveNames.get(fight?.moves[entry.dataset.slot]) ?? '';
  }
  sharePanel.hidden = !fight?.id;
  shareMessage.textContent = '';
}

document.getElementById('copy-fight-id').addEventListener('click', async () => {
  const id = currentId.value;
  try {
    await navigator.clipboard.writeText(id);
    if (currentId.value === id) shareMessage.textContent = 'Fight ID copied.';
  } catch {
    if (currentId.value !== id) return;
    currentId.select();
    shareMessage.textContent = 'Select and copy the fight ID.';
  }
});
