import {
  cleanText,
  findStationCandidates,
  getHostname,
  loadCountries,
  loadLanguages,
  loadTags,
  normalizeTag,
  registerStationClick,
  sanitizeHttpsUrl,
  SPECIAL_FILTERS
} from "./api.js";

const elements = {
  apiIndicator: document.querySelector("#apiIndicator"),
  apiIndicatorText: document.querySelector("#apiIndicatorText"),
  randomButton: document.querySelector("#randomButton"),
  countrySelect: document.querySelector("#countrySelect"),
  countryButton: document.querySelector("#countryButton"),
  countryHint: document.querySelector("#countryHint"),
  languageSelect: document.querySelector("#languageSelect"),
  languageHint: document.querySelector("#languageHint"),
  bitrateSelect: document.querySelector("#bitrateSelect"),
  hideRareTags: document.querySelector("#hideRareTags"),
  filterSummaryStatus: document.querySelector("#filterSummaryStatus"),
  includeTagSearch: document.querySelector("#includeTagSearch"),
  includeTagPicker: document.querySelector("#includeTagPicker"),
  includeTagTrigger: document.querySelector("#includeTagTrigger"),
  includeTagLabel: document.querySelector("#includeTagLabel"),
  includeTagMenu: document.querySelector("#includeTagMenu"),
  includeTagList: document.querySelector("#includeTagList"),
  includeTagMeta: document.querySelector("#includeTagMeta"),
  includeTagButton: document.querySelector("#includeTagButton"),
  includeTagChips: document.querySelector("#includeTagChips"),
  excludeTagSearch: document.querySelector("#excludeTagSearch"),
  excludeTagPicker: document.querySelector("#excludeTagPicker"),
  excludeTagTrigger: document.querySelector("#excludeTagTrigger"),
  excludeTagLabel: document.querySelector("#excludeTagLabel"),
  excludeTagMenu: document.querySelector("#excludeTagMenu"),
  excludeTagList: document.querySelector("#excludeTagList"),
  excludeTagMeta: document.querySelector("#excludeTagMeta"),
  excludeTagButton: document.querySelector("#excludeTagButton"),
  excludeTagChips: document.querySelector("#excludeTagChips"),
  shortcutSections: document.querySelector("#shortcutSections"),
  tagHint: document.querySelector("#tagHint"),
  clearFiltersButton: document.querySelector("#clearFiltersButton"),
  loadingRow: document.querySelector("#loadingRow"),
  loadingText: document.querySelector("#loadingText"),
  backButton: document.querySelector("#backButton"),
  nextButton: document.querySelector("#nextButton"),
  stationCard: document.querySelector("#stationCard"),
  stationStatus: document.querySelector("#stationStatus"),
  stationName: document.querySelector("#stationName"),
  stationLocation: document.querySelector("#stationLocation"),
  stationTags: document.querySelector("#stationTags"),
  stationLanguage: document.querySelector("#stationLanguage"),
  stationCodec: document.querySelector("#stationCodec"),
  stationBitrate: document.querySelector("#stationBitrate"),
  stationHomepage: document.querySelector("#stationHomepage"),
  stationHomepageHint: document.querySelector("#stationHomepageHint"),
  audioPlayer: document.querySelector("#audioPlayer"),
  playerHint: document.querySelector("#playerHint"),
  feedback: document.querySelector("#feedback"),
  feedbackText: document.querySelector("#feedbackText")
};

const selectedTags = { include: [], exclude: [] };
const tagPickerState = {
  include: { value: "", results: [], rendered: 0 },
  exclude: { value: "", results: [], rendered: 0 }
};
const TAG_RENDER_BATCH = 60;
let tagSearchIndex = [];
let knownTagStationCounts = new Map();
let defaultTagResults = [];
const recentStationIds = [];
const stationHistory = [];
const RECENT_LIMIT = 18;
const HISTORY_LIMIT = 30;
const MAX_INCLUDE_TAGS = 5;
const MAX_EXCLUDE_TAGS = 8;
const NO_TAG_LABEL = "Sem tag cadastrada";

// Usa CORS anônimo no áudio externo; não há fallback com credenciais.
// Estações que não permitem CORS são ignoradas em favor da próxima candidata.
const STRICT_ANONYMOUS_AUDIO = true;
const MAX_AUTO_ATTEMPTS = 8;
const AUDIO_START_TIMEOUT_MS = 15000;

// Ative para registrar diagnósticos de seleção e reprodução durante a depuração local.
const DEBUG_STATS = false;
const audioStats = { tentativas: 0, tocaram: 0, falharam: 0 };
let pendingClickUuid = "";

const QUICK_FILTERS = [
  {
    title: "Música e gêneros populares",
    type: "include",
    items: [
      [SPECIAL_FILTERS.MUSIC, "Música"],
      ["pop", "Pop"],
      ["rock", "Rock"],
      ["jazz", "Jazz"],
      ["electronic", "Eletrônica"],
      ["classical", "Clássica"],
      ["hip-hop", "Hip-hop"],
      ["reggae", "Reggae"]
    ]
  },
  {
    title: "Outros tipos de programação",
    type: "include",
    items: [
      ["news", "Notícias"],
      ["talk", "Debates e conversa"],
      ["sports", "Esportes"],
      ["podcast", "Podcasts"],
      ["comedy", "Comédia"],
      ["culture", "Cultura"],
      ["education", "Educação"],
      ["oldies", "Clássicos e antigas"]
    ]
  },
  {
    title: "Bloqueios rápidos",
    type: "exclude",
    items: [
      ["news", "Notícias"],
      ["talk", "Debates e conversa"],
      ["sports", "Esportes"],
      ["politics", "Política"],
      ["advertisement", "Publicidade"],
      [SPECIAL_FILTERS.RELIGION, "Religião e temas religiosos"]
    ]
  }
];

let isLoading = false;
let lastMode = { countryName: "" };
let currentStation = null;
let knownTags = [];
let historyIndex = -1;

const specialTagLabel = (value) => {
  if (value === SPECIAL_FILTERS.MUSIC) return "Música (todos os gêneros)";
  if (value === SPECIAL_FILTERS.NO_TAGS) return NO_TAG_LABEL;
  if (value === SPECIAL_FILTERS.RELIGION) return "Religião e temas religiosos";
  return "";
};

const tagLabel = (tag) => specialTagLabel(tag)
  || (String(tag).charAt(0).toLocaleUpperCase("pt-BR") + String(tag).slice(1));

const setFeedback = (message, type = "info") => {
  elements.feedbackText.textContent = message;
  elements.feedback.classList.remove("is-error", "is-success");
  if (type === "error") elements.feedback.classList.add("is-error");
  if (type === "success") elements.feedback.classList.add("is-success");
};

const updateButtons = () => {
  elements.randomButton.disabled = isLoading;
  elements.countryButton.disabled = isLoading || !elements.countrySelect.value;
  elements.countrySelect.disabled = isLoading || elements.countrySelect.options.length <= 1;
  elements.languageSelect.disabled = isLoading || elements.languageSelect.options.length <= 1;
  elements.bitrateSelect.disabled = isLoading;
  elements.hideRareTags.disabled = isLoading || !knownTags.length;
  elements.includeTagSearch.disabled = isLoading || !knownTags.length;
  elements.excludeTagSearch.disabled = isLoading || !knownTags.length;
  elements.includeTagTrigger.disabled = isLoading || !knownTags.length;
  elements.excludeTagTrigger.disabled = isLoading || !knownTags.length;
  elements.includeTagButton.disabled = isLoading || !tagPickerState.include.value;
  elements.excludeTagButton.disabled = isLoading || !tagPickerState.exclude.value;
  elements.nextButton.disabled = isLoading || !currentStation;
  elements.backButton.disabled = isLoading || historyIndex <= 0;
  elements.clearFiltersButton.disabled = isLoading;
  elements.shortcutSections.querySelectorAll("button").forEach((button) => {
    button.disabled = isLoading;
  });
};

const setBusy = (busy, message = "Procurando uma estação…") => {
  isLoading = busy;
  elements.loadingRow.hidden = !busy;
  elements.loadingText.textContent = message;
  updateButtons();
};

// Valida URLs de estações com a mesma política aplicada aos dados da API.
const safeHttpsUrl = (value) => sanitizeHttpsUrl(value);

const updateFilterHint = () => {
  const includeCount = selectedTags.include.length;
  const excludeCount = selectedTags.exclude.length;
  const selectedLanguage = elements.languageSelect.value;
  const bitrateMin = Number(elements.bitrateSelect.value) || 0;
  const parts = [];

  if (includeCount) parts.push(`${includeCount} tema(s) para incluir`);
  if (excludeCount) parts.push(`${excludeCount} tema(s) para bloquear`);
  if (selectedLanguage) {
    const option = elements.languageSelect.selectedOptions[0];
    parts.push(`idioma: ${option?.dataset.displayName || selectedLanguage}`);
  }
  if (bitrateMin > 0) parts.push(`qualidade mínima: ${bitrateMin} kbps`);

  const activeCount = includeCount + excludeCount + Number(Boolean(selectedLanguage)) + Number(bitrateMin > 0);
  elements.filterSummaryStatus.textContent = activeCount === 1
    ? "1 filtro ativo"
    : activeCount > 1 ? `${activeCount} filtros ativos` : "Nenhum filtro ativo";

  if (!parts.length) {
    elements.tagHint.textContent = `${knownTags.length.toLocaleString("pt-BR")} temas no catálogo. As descrições são colaborativas e podem estar incompletas.`;
    return;
  }

  const note = includeCount ? " Ao combinar temas para incluir, basta a estação corresponder a um deles." : "";
  elements.tagHint.textContent = `Filtros ativos: ${parts.join(" · ")}.${note}`;
};

const renderTagChips = (type) => {
  const container = type === "include" ? elements.includeTagChips : elements.excludeTagChips;
  container.replaceChildren();

  if (!selectedTags[type].length) {
    const empty = document.createElement("span");
    empty.className = "tag-empty";
    empty.textContent = type === "include" ? "Nenhum tema obrigatório" : "Nenhum tema bloqueado";
    container.append(empty);
    return;
  }

  selectedTags[type].forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = `tag-chip ${type === "exclude" ? "tag-chip-exclude" : ""}`;

    const label = document.createElement("span");
    label.textContent = tagLabel(tag);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "tag-chip-remove";
    removeButton.textContent = "×";
    removeButton.setAttribute("aria-label", `Remover ${tagLabel(tag)}`);
    removeButton.addEventListener("click", () => {
      selectedTags[type] = selectedTags[type].filter((item) => item !== tag);
      renderTagChips(type);
      updateFilterHint();
    });

    chip.append(label, removeButton);
    container.append(chip);
  });
};

const isAlreadySelected = (type, value) => selectedTags[type].some(
  (item) => normalizeTag(item) === normalizeTag(value)
);

const addTag = (type, rawValue) => {
  const value = String(rawValue ?? "").trim();
  if (!value) return;

  const current = selectedTags[type];
  const limit = type === "include" ? MAX_INCLUDE_TAGS : MAX_EXCLUDE_TAGS;
  if (isAlreadySelected(type, value)) {
    setFeedback("Esse tema já está selecionado.");
    return;
  }
  if (current.length >= limit) {
    setFeedback(`Você pode selecionar até ${limit} temas nessa lista.`, "error");
    return;
  }

  const otherType = type === "include" ? "exclude" : "include";
  selectedTags[otherType] = selectedTags[otherType].filter(
    (item) => normalizeTag(item) !== normalizeTag(value)
  );
  selectedTags[type] = [...current, value];

  renderTagChips("include");
  renderTagChips("exclude");
  updateFilterHint();
  setFeedback(`${tagLabel(value)} ${type === "include" ? "adicionado aos temas desejados" : "adicionado aos temas bloqueados"}.`);
};

const pickerElements = (type) => type === "include"
  ? { trigger: elements.includeTagTrigger, label: elements.includeTagLabel, menu: elements.includeTagMenu, list: elements.includeTagList, meta: elements.includeTagMeta, search: elements.includeTagSearch }
  : { trigger: elements.excludeTagTrigger, label: elements.excludeTagLabel, menu: elements.excludeTagMenu, list: elements.excludeTagList, meta: elements.excludeTagMeta, search: elements.excludeTagSearch };

const closeTagPicker = (type) => {
  const ui = pickerElements(type);
  ui.menu.hidden = true;
  ui.trigger.setAttribute("aria-expanded", "false");
};

const selectTagOption = (type, value, label) => {
  tagPickerState[type].value = value;
  pickerElements(type).label.textContent = label;
  closeTagPicker(type);
  updateButtons();
  pickerElements(type).trigger.focus();
};

const appendTagOptions = (type) => {
  const state = tagPickerState[type];
  const ui = pickerElements(type);
  const end = Math.min(state.rendered + TAG_RENDER_BATCH, state.results.length);
  const fragment = document.createDocumentFragment();

  for (let index = state.rendered; index < end; index += 1) {
    const item = state.results[index];
    const option = document.createElement("button");
    option.type = "button";
    option.className = `tag-picker-option${item.special ? " tag-picker-option-special" : ""}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(state.value === item.value));
    option.tabIndex = -1;
    option.textContent = item.stationCount === null
      ? item.label
      : `${item.label} · ${item.stationCount.toLocaleString("pt-BR")}`;
    option.addEventListener("click", () => selectTagOption(type, item.value, item.label));
    fragment.append(option);
  }

  ui.list.append(fragment);
  state.rendered = end;
  ui.meta.textContent = state.results.length
    ? `Mostrando ${state.rendered.toLocaleString("pt-BR")} de ${state.results.length.toLocaleString("pt-BR")} opções. Role para carregar mais.`
    : "Nenhum tema encontrado. Tente outro termo.";
};

const refreshTagPicker = (type, reset = true) => {
  const state = tagPickerState[type];
  const ui = pickerElements(type);
  if (reset) {
    state.rendered = 0;
    ui.list.replaceChildren();
  }
  appendTagOptions(type);
};

const openTagPicker = (type, focusList = false) => {
  const ui = pickerElements(type);
  const isOpen = !ui.menu.hidden;
  if (isOpen) {
    closeTagPicker(type);
    return;
  }

  // Renderiza as opções em lotes para manter o catálogo responsivo.
  refreshTagPicker(type, true);
  ui.menu.hidden = false;
  ui.trigger.setAttribute("aria-expanded", "true");
  if (focusList) requestAnimationFrame(() => ui.list.focus({ preventScroll: true }));
};

const searchTagPicker = (type) => {
  const ui = pickerElements(type);
  const query = normalizeTag(ui.search.value);
  const specialOptions = [
    { value: SPECIAL_FILTERS.MUSIC, label: "Música (todos os gêneros)", stationCount: null, special: true },
    { value: SPECIAL_FILTERS.NO_TAGS, label: NO_TAG_LABEL, stationCount: null, special: true },
    { value: SPECIAL_FILTERS.RELIGION, label: "Religião e temas religiosos", stationCount: null, special: true }
  ];
  const specials = query
    ? specialOptions.filter((item) => normalizeTag(item.label).includes(query))
    : specialOptions;
  const visibleTags = (query
    ? tagSearchIndex.filter((item) => item.normalizedName.includes(query))
    : defaultTagResults
  ).filter((item) => !elements.hideRareTags.checked || item.stationCount >= 4);

  tagPickerState[type].results = [...specials, ...visibleTags];
  if (!ui.menu.hidden) refreshTagPicker(type, true);
};

const addTagFromPicker = (type) => {
  const state = tagPickerState[type];
  if (!state.value) return;
  addTag(type, state.value);
  state.value = "";
  pickerElements(type).label.textContent = "Selecione um tema do catálogo…";
  updateButtons();
};

const onTagPickerScroll = (type) => {
  const ui = pickerElements(type);
  const state = tagPickerState[type];
  if (state.rendered >= state.results.length) return;
  if (ui.list.scrollTop + ui.list.clientHeight >= ui.list.scrollHeight - 70) {
    appendTagOptions(type);
  }
};

// A navegação por teclado do listbox carrega opções adicionais sob demanda.
const handleTagPickerKeydown = (type, event) => {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;

  const ui = pickerElements(type);
  let options = [...ui.list.querySelectorAll(".tag-picker-option")];
  if (!options.length) return;

  const activeIndex = options.indexOf(document.activeElement);
  let nextIndex;

  if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = options.length - 1;
  } else if (event.key === "ArrowUp") {
    nextIndex = activeIndex < 0 ? options.length - 1 : activeIndex - 1;
    if (nextIndex < 0) {
      event.preventDefault();
      ui.list.focus({ preventScroll: true });
      return;
    }
  } else {
    nextIndex = activeIndex + 1;
    if (nextIndex >= options.length && tagPickerState[type].rendered < tagPickerState[type].results.length) {
      const previousLength = options.length;
      appendTagOptions(type);
      options = [...ui.list.querySelectorAll(".tag-picker-option")];
      nextIndex = previousLength;
    }
    if (nextIndex >= options.length) return;
  }

  event.preventDefault();
  const nextOption = options[nextIndex];
  nextOption.focus({ preventScroll: true });
  nextOption.scrollIntoView({ block: "nearest" });
};

const createOption = (value, label) => {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
};


const createShortcutButton = (type, value, label) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `shortcut-chip ${type === "exclude" ? "shortcut-chip-block" : ""}`;
  button.dataset.addTag = type;
  button.dataset.tag = value;
  button.textContent = `${type === "include" ? "+" : "−"} ${label}`;
  button.addEventListener("click", () => addTag(type, value));
  return button;
};

const populateShortcuts = () => {
  const fragment = document.createDocumentFragment();

  QUICK_FILTERS.forEach((groupConfig) => {
    const section = document.createElement("section");
    section.className = "shortcut-group";

    const heading = document.createElement("h4");
    heading.textContent = groupConfig.title;
    section.append(heading);

    const chips = document.createElement("div");
    chips.className = "shortcut-chips";

    groupConfig.items.forEach(([value, label]) => {
      const isSpecial = Object.values(SPECIAL_FILTERS).includes(value);
      const stationCount = knownTagStationCounts.get(normalizeTag(value)) ?? 0;
      const exists = isSpecial || (stationCount > 0 && (!elements.hideRareTags.checked || stationCount >= 4));
      if (exists) chips.append(createShortcutButton(groupConfig.type, value, label));
    });

    if (chips.children.length) section.append(chips);
    fragment.append(section);
  });

  elements.shortcutSections.replaceChildren(fragment);
  updateButtons();
};

const renderTags = (tags) => {
  const values = String(tags ?? "")
    .split(",")
    .map((tag) => cleanText(tag, 40))
    .filter(Boolean)
    .slice(0, 5);

  elements.stationTags.textContent = values.length ? values.join(" · ") : NO_TAG_LABEL;
};

const renderStation = (station) => {
  currentStation = station;
  elements.stationCard.classList.remove("is-empty");
  elements.stationStatus.textContent = "Última verificação positiva";
  elements.stationName.textContent = cleanText(station.name, 100) || "Estação sem nome";

  let countryLabel = cleanText(station.country, 60);
  if (station.countrycode && typeof Intl.DisplayNames === "function") {
    try {
      countryLabel = new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(station.countrycode.toUpperCase()) || countryLabel;
    } catch {
      // Mantém o nome do país recebido no diretório se a conversão falhar.
    }
  }

  const locationParts = [countryLabel, cleanText(station.state, 60)].filter(Boolean);
  elements.stationLocation.textContent = locationParts.length
    ? locationParts.join(" · ")
    : "Localização não informada";

  renderTags(station.tags);
  elements.stationLanguage.textContent = cleanText(station.language, 60) || "Não informado";
  elements.stationCodec.textContent = cleanText(station.codec, 20) || "Desconhecido";
  elements.stationBitrate.textContent = Number(station.bitrate) > 0
    ? `${Number(station.bitrate)} kbps`
    : "Não informado";

  // Exibe o hostname validado junto ao link externo da emissora.
  const homepage = safeHttpsUrl(station.homepage);
  elements.stationHomepage.hidden = !homepage;
  elements.stationHomepageHint.hidden = !homepage;
  if (homepage) {
    elements.stationHomepage.href = homepage;
    elements.stationHomepage.textContent = `Visitar site da emissora (${getHostname(homepage)}) ↗`;
  } else {
    elements.stationHomepage.removeAttribute("href");
  }

  elements.playerHint.textContent = "A transmissão vem diretamente da emissora. Algumas rádios podem estar temporariamente indisponíveis.";
};

const rememberStation = (stationUuid) => {
  if (!stationUuid) return;
  const existingIndex = recentStationIds.indexOf(stationUuid);
  if (existingIndex !== -1) recentStationIds.splice(existingIndex, 1);
  recentStationIds.push(stationUuid);
  while (recentStationIds.length > RECENT_LIMIT) recentStationIds.shift();
};

const addStationToHistory = (station) => {
  if (historyIndex < stationHistory.length - 1) {
    stationHistory.splice(historyIndex + 1);
  }
  stationHistory.push(station);
  if (stationHistory.length > HISTORY_LIMIT) stationHistory.shift();
  historyIndex = stationHistory.length - 1;
};

// Retornos: playing, needs-gesture, aborted, failed ou blocked.
const playStation = async (station, { countClick = true } = {}) => {
  elements.audioPlayer.pause();
  elements.audioPlayer.removeAttribute("src");
  elements.audioPlayer.load();
  pendingClickUuid = "";

  renderStation(station);
  updateButtons();

  const streamUrl = safeHttpsUrl(station.url_resolved || station.url);
  if (!streamUrl) {
    setFeedback("Essa estação foi bloqueada por segurança (endereço incompatível ou não confiável). Gere outra rádio.", "error");
    elements.stationStatus.textContent = "Transmissão bloqueada";
    return "blocked";
  }

  elements.stationStatus.textContent = "Conectando…";
  // Define o modo CORS antes de atribuir a URL da transmissão.
  if (STRICT_ANONYMOUS_AUDIO) {
    elements.audioPlayer.crossOrigin = "anonymous";
  } else {
    elements.audioPlayer.removeAttribute("crossorigin");
  }
  elements.audioPlayer.src = streamUrl;
  elements.audioPlayer.load();
  if (countClick) {
    rememberStation(station.stationuuid);
    // Registra a sintonia somente depois que o elemento de áudio começa a reproduzir.
    pendingClickUuid = station.stationuuid;
  }
  setFeedback("Conectando à transmissão da emissora…");

  let startupTimeoutId;
  try {
    const playPromise = elements.audioPlayer.play();
    const timeoutPromise = new Promise((_, reject) => {
      startupTimeoutId = window.setTimeout(() => {
        const timeoutError = new Error("A transmissão não iniciou dentro do tempo esperado.");
        timeoutError.name = "TimeoutError";
        reject(timeoutError);
      }, AUDIO_START_TIMEOUT_MS);
    });
    await Promise.race([Promise.resolve(playPromise), timeoutPromise]);
    return "playing";
  } catch (error) {
    if (error?.name === "NotAllowedError") {
      setFeedback("O navegador não iniciou automaticamente. Use o botão de reprodução do player.");
      return "needs-gesture";
    }
    if (error?.name === "AbortError") return "aborted";
    if (error?.name === "TimeoutError") {
      elements.audioPlayer.pause();
      elements.audioPlayer.removeAttribute("src");
      elements.audioPlayer.load();
      pendingClickUuid = "";
      setFeedback("A emissora demorou demais para iniciar. Vou tentar outra estação…", "error");
      elements.stationStatus.textContent = "Tempo de conexão esgotado";
      return "failed";
    }

    setFeedback("Não foi possível iniciar essa transmissão. Experimente gerar outra rádio.", "error");
    elements.stationStatus.textContent = "Falha ao conectar";
    return "failed";
  } finally {
    if (startupTimeoutId !== undefined) window.clearTimeout(startupTimeoutId);
  }
};

const activeFilters = () => ({
  includeTags: [...selectedTags.include],
  excludeTags: [...selectedTags.exclude],
  language: elements.languageSelect.value,
  bitrateMin: Number(elements.bitrateSelect.value) || 0
});

const logAttempt = (station, outcome) => {
  audioStats.tentativas += 1;
  if (outcome === "playing") audioStats.tocaram += 1;
  if (outcome === "failed") audioStats.falharam += 1;
  if (!DEBUG_STATS) return;
  const host = getHostname(station.url_resolved || station.url) || "?";
  console.info(`[Rádio Mundo] ${outcome} · ${host} · tocaram ${audioStats.tocaram} de ${audioStats.tentativas} tentativas`);
};

const tune = async (countryName = "") => {
  if (isLoading) return;

  lastMode = { countryName };
  setBusy(true, countryName ? `Procurando rádios em ${countryName}…` : "Explorando estações pelo mundo…");
  setFeedback(countryName ? `Buscando uma estação em ${countryName}.` : "Procurando uma estação em algum lugar do mundo.");

  try {
    const candidates = await findStationCandidates(countryName, recentStationIds, activeFilters());
    const maxAttempts = STRICT_ANONYMOUS_AUDIO ? Math.min(MAX_AUTO_ATTEMPTS, candidates.length) : 1;
    let outcome = "failed";

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const station = candidates[attempt];
      if (attempt > 0) {
        setBusy(true, `Procurando uma rádio compatível com o modo seguro… (${attempt + 1}/${maxAttempts})`);
      }

      outcome = await playStation(station);
      logAttempt(station, outcome);

      // Armazena no histórico apenas estações que alcançaram um estado reproduzível.
      if (outcome === "playing" || outcome === "needs-gesture") addStationToHistory(station);
      if (outcome !== "failed" && outcome !== "blocked") break;
    }

    if (STRICT_ANONYMOUS_AUDIO && (outcome === "failed" || outcome === "blocked")) {
      setFeedback(`Testei ${maxAttempts} estação(ões) e nenhuma era compatível com o modo seguro agora. Tente de novo, outro país ou menos filtros.`, "error");
      elements.stationStatus.textContent = "Nenhuma compatível agora";
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ocorreu um erro inesperado.";
    elements.apiIndicator.classList.add("is-error");
    elements.apiIndicatorText.textContent = "diretório instável";
    setFeedback(message, "error");
    elements.stationStatus.textContent = "Sem conexão ou resultado";
  } finally {
    setBusy(false);
  }
};

const goBack = async () => {
  if (isLoading || historyIndex <= 0) return;
  historyIndex -= 1;
  const previousStation = stationHistory[historyIndex];
  setBusy(true, "Voltando à estação anterior…");
  try {
    const outcome = await playStation(previousStation, { countClick: false });
    if (outcome !== "failed" && outcome !== "blocked") setFeedback("Você voltou à estação anterior.");
  } finally {
    setBusy(false);
  }
};

const populateCountries = async () => {
  try {
    const countries = await loadCountries();
    const fragment = document.createDocumentFragment();
    fragment.append(createOption("", "Selecione um país"));

    countries.forEach(({ name, stationCount }) => {
      // Preserva o valor original do país nas buscas e higieniza apenas o rótulo exibido.
      fragment.append(createOption(name, `${cleanText(name, 60)} (${stationCount.toLocaleString("pt-BR")})`));
    });

    elements.countrySelect.replaceChildren(fragment);
    elements.countryHint.textContent = countries.length
      ? `${countries.length.toLocaleString("pt-BR")} países disponíveis para explorar.`
      : "Nenhum país disponível no momento.";
    elements.apiIndicator.classList.remove("is-error");
    elements.apiIndicatorText.textContent = "diretório conectado";
  } catch {
    elements.countrySelect.replaceChildren(createOption("", "Lista de países indisponível"));
    elements.countryHint.textContent = "Não foi possível carregar os países. A sintonia aleatória ainda pode funcionar.";
    elements.apiIndicator.classList.add("is-error");
    elements.apiIndicatorText.textContent = "diretório instável";
  }
  updateButtons();
};

const localizedLanguageName = (isoCode, fallback) => {
  const safeFallback = cleanText(fallback, 80);
  if (typeof Intl.DisplayNames !== "function" || !/^[a-z]{2,3}$/i.test(String(isoCode ?? ""))) {
    return safeFallback;
  }
  try {
    return cleanText(new Intl.DisplayNames(["pt-BR"], { type: "language" }).of(isoCode), 80) || safeFallback;
  } catch {
    return safeFallback;
  }
};

const populateLanguages = async () => {
  try {
    const languages = await loadLanguages();
    const fragment = document.createDocumentFragment();
    fragment.append(createOption("", "Qualquer idioma"));

    languages.forEach(({ name, isoCode, stationCount }) => {
      const originalName = cleanText(name, 80);
      const localizedName = localizedLanguageName(isoCode, originalName);
      const displayName = localizedName.toLocaleLowerCase("pt-BR") === originalName.toLocaleLowerCase("pt-BR")
        ? originalName
        : `${localizedName} (${originalName})`;
      const option = createOption(name, `${displayName} · ${stationCount.toLocaleString("pt-BR")}`);
      option.dataset.displayName = displayName;
      fragment.append(option);
    });

    elements.languageSelect.replaceChildren(fragment);
    elements.languageHint.textContent = languages.length
      ? "Idioma informado pelas próprias emissoras; os dados podem estar incompletos."
      : "Nenhum idioma disponível no momento.";
  } catch {
    elements.languageSelect.replaceChildren(createOption("", "Idiomas indisponíveis"));
    elements.languageHint.textContent = "Não foi possível carregar os idiomas. Os demais filtros continuam disponíveis.";
  }
  updateButtons();
  updateFilterHint();
};

const populateTags = async () => {
  try {
    knownTags = await loadTags();
    knownTagStationCounts = new Map(knownTags.map(({ name, stationCount }) => [normalizeTag(name), stationCount]));
    tagSearchIndex = knownTags.map(({ name, stationCount }) => ({
      name,
      label: cleanText(name, 80),
      value: name,
      stationCount,
      normalizedName: normalizeTag(name),
      special: false
    }));

    const popular = tagSearchIndex.slice(0, 24);
    const popularNames = new Set(popular.map(({ normalizedName }) => normalizedName));
    const alphabetical = tagSearchIndex
      .filter(({ normalizedName }) => !popularNames.has(normalizedName))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    defaultTagResults = [...popular, ...alphabetical];

    ["include", "exclude"].forEach((type) => searchTagPicker(type));

    populateShortcuts();
    updateFilterHint();
  } catch {
    knownTags = [];
    tagSearchIndex = [];
    knownTagStationCounts = new Map();
    defaultTagResults = [];
    elements.includeTagLabel.textContent = "Catálogo indisponível";
    elements.excludeTagLabel.textContent = "Catálogo indisponível";
    elements.tagHint.textContent = "Não foi possível carregar as tags da API. Os filtros ficam indisponíveis até o catálogo responder.";
    updateButtons();
  }
};

elements.randomButton.addEventListener("click", () => tune());
elements.countryButton.addEventListener("click", () => {
  const countryName = elements.countrySelect.value;
  if (countryName) tune(countryName);
});
elements.countrySelect.addEventListener("change", updateButtons);
elements.nextButton.addEventListener("click", () => tune(lastMode.countryName));
elements.backButton.addEventListener("click", goBack);
elements.includeTagTrigger.addEventListener("click", () => openTagPicker("include", true));
elements.excludeTagTrigger.addEventListener("click", () => openTagPicker("exclude", true));
elements.includeTagButton.addEventListener("click", () => addTagFromPicker("include"));
elements.excludeTagButton.addEventListener("click", () => addTagFromPicker("exclude"));
elements.includeTagSearch.addEventListener("focus", () => {
  searchTagPicker("include");
  if (elements.includeTagMenu.hidden) openTagPicker("include");
});
elements.excludeTagSearch.addEventListener("focus", () => {
  searchTagPicker("exclude");
  if (elements.excludeTagMenu.hidden) openTagPicker("exclude");
});
elements.includeTagSearch.addEventListener("input", () => {
  searchTagPicker("include");
  if (elements.includeTagMenu.hidden) openTagPicker("include");
});
elements.excludeTagSearch.addEventListener("input", () => {
  searchTagPicker("exclude");
  if (elements.excludeTagMenu.hidden) openTagPicker("exclude");
});
elements.includeTagList.addEventListener("scroll", () => onTagPickerScroll("include"));
elements.excludeTagList.addEventListener("scroll", () => onTagPickerScroll("exclude"));
elements.includeTagList.addEventListener("keydown", (event) => handleTagPickerKeydown("include", event));
elements.excludeTagList.addEventListener("keydown", (event) => handleTagPickerKeydown("exclude", event));
elements.includeTagSearch.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" || elements.includeTagMenu.hidden) return;
  const firstOption = elements.includeTagList.querySelector(".tag-picker-option");
  if (firstOption) {
    event.preventDefault();
    firstOption.focus({ preventScroll: true });
  }
});
elements.excludeTagSearch.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" || elements.excludeTagMenu.hidden) return;
  const firstOption = elements.excludeTagList.querySelector(".tag-picker-option");
  if (firstOption) {
    event.preventDefault();
    firstOption.focus({ preventScroll: true });
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!elements.includeTagPicker.contains(event.target)) closeTagPicker("include");
  if (!elements.excludeTagPicker.contains(event.target)) closeTagPicker("exclude");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    const openType = !elements.includeTagMenu.hidden
      ? "include"
      : !elements.excludeTagMenu.hidden ? "exclude" : "";
    closeTagPicker("include");
    closeTagPicker("exclude");
    if (openType) pickerElements(openType).trigger.focus();
  }
});
elements.languageSelect.addEventListener("change", updateFilterHint);
elements.bitrateSelect.addEventListener("change", updateFilterHint);
elements.hideRareTags.addEventListener("change", () => {
  searchTagPicker("include");
  searchTagPicker("exclude");
  populateShortcuts();
  const hidden = elements.hideRareTags.checked;
  setFeedback(hidden
    ? "Tópicos cadastrados em menos de quatro estações foram ocultados dos seletores."
    : "Todos os tópicos do catálogo estão disponíveis nos seletores.");
});
elements.clearFiltersButton.addEventListener("click", () => {
  selectedTags.include = [];
  selectedTags.exclude = [];
  elements.languageSelect.value = "";
  elements.bitrateSelect.value = "0";
  tagPickerState.include.value = "";
  tagPickerState.exclude.value = "";
  elements.includeTagLabel.textContent = "Selecione um tema do catálogo…";
  elements.excludeTagLabel.textContent = "Selecione um tema do catálogo…";
  updateButtons();
  renderTagChips("include");
  renderTagChips("exclude");
  updateFilterHint();
  setFeedback("Todos os filtros foram removidos.");
});

elements.audioPlayer.addEventListener("playing", () => {
  if (pendingClickUuid) {
    void registerStationClick(pendingClickUuid);
    pendingClickUuid = "";
  }
  elements.stationStatus.textContent = "Ao vivo · reproduzindo";
  setFeedback("Você está ouvindo uma transmissão real desta emissora.", "success");
});
elements.audioPlayer.addEventListener("waiting", () => {
  elements.stationStatus.textContent = "Carregando áudio…";
  setFeedback("A transmissão está carregando. Algumas emissoras demoram alguns segundos.");
});
elements.audioPlayer.addEventListener("stalled", () => {
  elements.stationStatus.textContent = "Conexão instável";
  setFeedback("O áudio parou de chegar por enquanto. Aguarde um instante ou escolha outra rádio.");
});
elements.audioPlayer.addEventListener("error", () => {
  elements.stationStatus.textContent = "Estação indisponível";
  setFeedback("Essa emissora não conseguiu transmitir para o navegador. Gere outra rádio para continuar.", "error");
});
elements.audioPlayer.addEventListener("pause", () => {
  if (currentStation && !elements.audioPlayer.error) {
    elements.stationStatus.textContent = "Reprodução pausada";
  }
});

renderTagChips("include");
renderTagChips("exclude");
updateButtons();
void Promise.all([populateCountries(), populateTags(), populateLanguages()]);
