// Motore di ricerca negli elenchi: un campo «Cerca…» sopra gli elenchi di negozi e finestre di dialogo, inventario,
// telefono e mappa. Filtra le righe mentre scrivi (senza distinguere maiuscole, minuscole e accenti; tutte le parole
// devono comparire), nasconde i titoli delle sezioni rimaste vuote e ricorda la ricerca quando l'elenco si ridisegna
// (dopo un acquisto, un cambio di pagina…). Si confronta il testo mostrato a schermo, già nella lingua del gioco.
// Esc cancella la ricerca (con il campo vuoto chiude la finestra come sempre); Invio apre la prima riga trovata se
// la riga stessa è un pulsante (luoghi della mappa, contatti, oggetti), mai un acquisto.

/** Contenitori considerati elenchi; le loro righe sono i figli diretti. */
const LIST_SEL = '.shop-list, .ph-list, .lv-list, .res-list, .bk-list, .sw-list, .inv-tiles, .places-list, [data-search-list]';
/** Figli che non sono righe (messaggi di elenco vuoto, avvisi). */
const SKIP_ROW = '.ph-empty, .ls-empty, .muted, .warn, .ok, .list-search';
/** Titoli di sezione da nascondere quando l'elenco che segue non ha risultati. */
const HEAD_SEL = '.ph-sec, .shop-section, .dlg-h, .list-title, h3, h4';
const memory = new Map(); // chiave → testo cercato

/** Testo normalizzato per il confronto: minuscolo, senza accenti e spazi doppi. */
export function normText(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

function rowsOf(list) {
  return [...list.children].filter((el) => el.nodeType === 1 && !el.matches(SKIP_ROW));
}

/** Dimentica la ricerca salvata (o tutte). */
export function forgetSearch(key = null) {
  if (key === null) memory.clear();
  else memory.delete(key);
}

/**
 * Aggiunge il campo di ricerca in scope, prima del primo elenco (o prima di `before`, oppure in fondo a `into`), se gli
 * elenchi hanno almeno `min` righe. key = memoria della ricerca tra un disegno e l'altro; focus = rimette il cursore
 * nel campo. Ritorna il campo di testo (o null se l'elenco è troppo corto).
 */
export function attachListSearch(scope, { key = '', min = 4, placeholder = 'Cerca…', before = null, into = null, focus = false } = {}) {
  if (!scope) return null;
  const lists = [...scope.querySelectorAll(LIST_SEL)];
  const total = lists.reduce((n, l) => n + rowsOf(l).length, 0);
  if (!lists.length || total < min) return null;
  const wrap = document.createElement('div');
  wrap.className = 'list-search';
  wrap.innerHTML = '<span class="ls-ico" aria-hidden="true">⌕</span><input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40"><button type="button" class="ls-clear hidden" aria-label="Cancella la ricerca">✕</button>';
  const input = wrap.querySelector('input');
  const clear = wrap.querySelector('.ls-clear');
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);
  const empty = document.createElement('p');
  empty.className = 'ls-empty hidden';
  empty.textContent = 'Nessun risultato.';
  // Il campo va sopra il titolo della prima sezione (es. «Persone» nella rubrica), non tra il titolo e l'elenco
  let first = lists[0];
  while (first.previousElementSibling && first.previousElementSibling.matches(HEAD_SEL)) first = first.previousElementSibling;
  if (into) {
    into.appendChild(wrap);
    first.before(empty);
  } else {
    const anchor = before || first;
    anchor.parentNode.insertBefore(wrap, anchor);
    wrap.after(empty);
  }

  const apply = () => {
    const words = normText(input.value).split(' ').filter(Boolean);
    let shown = 0;
    for (const list of lists) {
      let vis = 0;
      for (const row of rowsOf(list)) {
        const text = normText(`${row.textContent} ${row.getAttribute('title') || ''} ${row.dataset.search || ''}`);
        const ok = !words.length || words.every((w) => text.includes(w));
        row.classList.toggle('ls-hide', !ok);
        if (ok) vis++;
      }
      const none = words.length > 0 && vis === 0;
      list.classList.toggle('ls-hide', none);
      const head = list.previousElementSibling;
      if (head && head.matches(HEAD_SEL)) head.classList.toggle('ls-hide', none);
      shown += vis;
    }
    empty.classList.toggle('hidden', !(words.length && shown === 0));
    clear.classList.toggle('hidden', !input.value);
    if (key) memory.set(key, input.value);
  };
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && input.value) {
      e.preventDefault();
      e.stopPropagation();
      input.value = '';
      apply();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      e.stopPropagation();
      for (const list of lists) {
        const row = rowsOf(list).find((r) => !r.classList.contains('ls-hide'));
        if (row) {
          if (row.matches('button, [data-esc], [data-tb]')) row.click();
          break;
        }
      }
    }
  });
  clear.addEventListener('click', () => {
    input.value = '';
    apply();
    input.focus({ preventScroll: true });
  });
  if (key && memory.has(key)) input.value = memory.get(key);
  apply();
  if (focus) {
    input.focus({ preventScroll: true });
    const n = input.value.length;
    try { input.setSelectionRange(n, n); } catch (e) { /* campo search senza selezione */ }
  }
  return input;
}

/** Il campo di ricerca di scope ha il cursore (da passare come focus al prossimo disegno)? */
export function searchHasFocus(scope) {
  const a = document.activeElement;
  return !!(scope && a && scope.contains(a) && a.closest('.list-search'));
}
