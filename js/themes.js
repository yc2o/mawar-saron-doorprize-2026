globalThis.Doorprize = globalThis.Doorprize || {};

(function () {
  const CUSTOM_ID = 'custom';

  const PRESETS = [
    {
      id: 'rose-of-sharon',
      palette: { ground: '#0f231d', surface: '#f7f1e3', primary: '#b01f30', secondary: '#1f7a52', tertiary: '#e8ab30' },
    },
    {
      id: 'bethlehem-night',
      palette: { ground: '#0a1833', surface: '#11264d', primary: '#2f6fd6', secondary: '#0f7d86', tertiary: '#f3cf62' },
    },
    {
      id: 'christmas-candle',
      palette: { ground: '#2b0e12', surface: '#3f151a', primary: '#e2661d', secondary: '#a31f2f', tertiary: '#f8c64d' },
    },
    {
      id: 'pine-forest',
      palette: { ground: '#0e1c14', surface: '#16301f', primary: '#2f8f55', secondary: '#1b6470', tertiary: '#c22f2a' },
    },
    {
      id: 'magi-gold',
      palette: { ground: '#2a1c0d', surface: '#f8e9c0', primary: '#d2911f', secondary: '#8f2a24', tertiary: '#23827c' },
    },
    {
      id: 'christmas-dawn',
      palette: { ground: '#f2d3d0', surface: '#fffafa', primary: '#c93a48', secondary: '#33699f', tertiary: '#f2a044' },
    },
    {
      id: 'shepherds-field',
      palette: { ground: '#d5e0bd', surface: '#fbfdf4', primary: '#4b8431', secondary: '#2f7c9f', tertiary: '#e6b332' },
    },
    {
      id: 'lake-galilee',
      palette: { ground: '#bfdde2', surface: '#f6fcfd', primary: '#12687c', secondary: '#35a093', tertiary: '#e8734a' },
    },
  ];

  /** Unknown ids resolve to the first preset, so stored settings never leave the page bare. */
  function findPreset(id) {
    return PRESETS.find((preset) => preset.id === id) || PRESETS[0];
  }

  function paletteFor({ themeId, customPalette }) {
    return themeId === CUSTOM_ID ? customPalette : findPreset(themeId).palette;
  }

  globalThis.Doorprize.themes = { CUSTOM_ID, PRESETS, findPreset, paletteFor };
})();
