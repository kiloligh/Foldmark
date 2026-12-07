const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const running = new Map();

// Cancel only our transitions. The editor owns its caret and selection effects.
function arrive(element, offset, duration) {
  running.get(element)?.cancel();
  if (reduced.matches) return;
  const animation = element.animate([
    {opacity: 0.72, transform: offset},
    {opacity: 1, transform: 'none'}
  ], {duration, easing: 'cubic-bezier(.2,.75,.25,1)'});
  running.set(element, animation);
  animation.onfinish = animation.oncancel = () => {
    if (running.get(element) === animation) running.delete(element);
  };
}

reduced.addEventListener('change', () => {
  if (reduced.matches) for (const animation of running.values()) animation.cancel();
});

export function showDocument(panes) {
  arrive(panes, 'translateY(4px)', 155);
}

export function showMode(previous, next) {
  if (previous === next) return;
  // Keep the pane the user was already reading still when opening split view.
  if (next === 'split') {
    const fromRead = previous === 'read';
    arrive(document.querySelector(fromRead ? '#edit-pane' : '#read-pane'),
      fromRead ? 'translateX(-6px)' : 'translateX(6px)', 175);
  } else {
    arrive(document.querySelector(next === 'edit' ? '#edit-pane' : '#read-pane'),
      'translateY(2px)', 140);
  }
}
