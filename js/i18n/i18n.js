globalThis.Doorprize = globalThis.Doorprize || {};

// Holds one dictionary per language and writes the current one into the page. An element
// names its text with data-i18n and its spoken label with data-i18n-label.
(function () {
  const DEFAULT_LANGUAGE = 'id';
  const dictionaries = new Map();
  let language = DEFAULT_LANGUAGE;

  const strings = () => dictionaries.get(language);
  const isKnown = (code) => dictionaries.has(code);
  const lookUp = (key) => key.split('.').reduce((branch, part) => branch[part], strings());

  /** Fills every marked element inside `scope`. */
  function apply(scope) {
    for (const element of scope.querySelectorAll('[data-i18n]')) element.textContent = lookUp(element.dataset.i18n);
    for (const element of scope.querySelectorAll('[data-i18n-label]')) {
      element.setAttribute('aria-label', lookUp(element.dataset.i18nLabel));
    }
  }

  globalThis.Doorprize.i18n = {
    DEFAULT_LANGUAGE,
    add: (code, dictionary) => dictionaries.set(code, dictionary),
    isKnown,
    languages: () => [...dictionaries.keys()],
    dictionary: (code) => dictionaries.get(code),
    use(code) { language = isKnown(code) ? code : DEFAULT_LANGUAGE; },
    get language() { return language; },
    get strings() { return strings(); },
    apply,
  };
})();
