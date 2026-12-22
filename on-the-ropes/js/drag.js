'use strict';

// Drag a card to rearrange it. Any row marked data-sort can be reordered by
// dragging one of its data-sort-i items onto another; letting go there calls
// ACTIONS['sort-drop']. A press that does not travel is still an ordinary tap.

// How far a press must travel, in screen pixels, before it becomes a drag.
// Generous, so a finger that slips while tapping a card does not pick it up.
const DRAG_START = 16;

let drag = null;

// A pool space has no box of its own: its card is what is seen and moved.
function seen(el) {
  return getComputedStyle(el).display === 'contents' ? el.firstElementChild || el : el;
}

function centreOf(el) {
  const r = seen(el).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}

function dragDown(event) {
  if (drag || event.button > 0) return;
  const item = event.target.closest('[data-sort-i]');
  const box = item && item.closest('[data-sort]');
  // The buttons under a pool card are for tapping only.
  if (!box || event.target.closest('.slot-btns')) return;
  drag = { item, box, id: event.pointerId, x: event.clientX, y: event.clientY, home: centreOf(item), live: false, over: null };
}

function dragMove(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  const body = seen(drag.item);
  if (!drag.live) {
    if (Math.hypot(dx, dy) < DRAG_START) return;
    drag.live = true;
    body.classList.add('dragging');
    drag.box.classList.add('sorting');
  }
  event.preventDefault();
  const k = document.getElementById('stage').getBoundingClientRect().width / 1920 || 1;
  body.style.transform = 'translate(' + dx / k + 'px, ' + dy / k + 'px) scale(1.05) rotate(2deg)';

  // The card would land on whichever other card the finger is nearest, unless
  // it is still nearer to where it started.
  let best = null;
  let bestD = Math.hypot(event.clientX - drag.home.x, event.clientY - drag.home.y);
  drag.box.querySelectorAll('[data-sort-i]').forEach((other) => {
    if (other === drag.item || other.closest('[data-sort]') !== drag.box) return;
    const c = centreOf(other);
    const d = Math.hypot(event.clientX - c.x, event.clientY - c.y);
    if (d < bestD && d < Math.max(c.w, c.h)) {
      bestD = d;
      best = other;
    }
  });
  if (best !== drag.over) {
    if (drag.over) seen(drag.over).classList.remove('drop-target');
    if (best) seen(best).classList.add('drop-target');
    drag.over = best;
  }
}

function dragEnd(event, cancelled) {
  if (!drag || event.pointerId !== drag.id) return;
  const { item, box, over, live } = drag;
  drag = null;
  if (!live) return;
  const body = seen(item);
  if (over) seen(over).classList.remove('drop-target');
  box.classList.remove('sorting');

  // The tap that would follow a drag is swallowed, so letting go never also
  // selects or opens the card.
  const swallow = (click) => {
    click.stopPropagation();
    click.preventDefault();
    document.removeEventListener('click', swallow, true);
  };
  document.addEventListener('click', swallow, true);
  setTimeout(() => document.removeEventListener('click', swallow, true), 350);

  if (over && !cancelled) {
    body.classList.remove('dragging');
    body.style.transform = '';
    ACTIONS['sort-drop']({ kind: box.dataset.sort, p: box.dataset.p, from: item.dataset.sortI, to: over.dataset.sortI });
  } else {
    // Dropped on nothing: the card slides home.
    body.classList.add('drag-home');
    body.style.transform = '';
    setTimeout(() => body.classList.remove('dragging', 'drag-home'), 200);
  }
}

function bootDrag() {
  document.addEventListener('pointerdown', dragDown);
  document.addEventListener('pointermove', dragMove, { passive: false });
  document.addEventListener('pointerup', (event) => dragEnd(event, false));
  document.addEventListener('pointercancel', (event) => dragEnd(event, true));
}
