// node:sqlite prints an ExperimentalWarning on import; it's fine for this use. Swap Node's default
// warning printer for one that skips that single message. Import before anything loads node:sqlite.
process.removeAllListeners('warning');
process.on('warning', (w) => {
  if (w.name === 'ExperimentalWarning' && /SQLite/.test(w.message)) return;
  console.warn(`(node) ${w.name}: ${w.message}`);
});
